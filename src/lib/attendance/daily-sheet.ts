import ExcelJS from "exceljs"
import type { AttendanceStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { STATUS_LABELS, buildAttendanceReport, type ReportSession } from "@/lib/attendance/reports"

/**
 * Günlük yoklama listesi (Excel): seçilen günün etüt (ÖÇG + kulüp) ya da ders oturumları.
 * Her oturum iki sütun: öğrenci adı | yoklama durumu. Başka bilgi yazılmaz.
 * Öğrenci listesi oturumun güncel listesi + o gün yoklamada adı geçenlerdir.
 */

export type DailySheetType = "ETUT" | "CLASS"

export const DAILY_SHEET_TYPES: { id: DailySheetType; label: string }[] = [
  { id: "ETUT", label: "Etüt programı (ÖÇG + kulüp)" },
  { id: "CLASS", label: "Ders programı" },
]

const DAY_NAMES = ["", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]

const STATUS_FILL: Record<AttendanceStatus, string> = {
  PRESENT: "FFDCFCE7",
  ABSENT: "FFFEE2E2",
  LATE: "FFFEF3C7",
  EXCUSED: "FFE0E7FF",
}

type Student = { id: string; firstName: string; lastName: string }
type Column = { title: string; rows: { name: string; status: string; fill?: string }[] }

export function parseDailySheetType(raw: string | null | undefined): DailySheetType {
  return String(raw || "").toUpperCase() === "CLASS" ? "CLASS" : "ETUT"
}

const studentSelect = { id: true, firstName: true, lastName: true } as const
const nameOf = (s: Student) => `${s.firstName} ${s.lastName}`.trim()

/** Planlanan oturumların güncel öğrenci listeleri (sourceId → öğrenciler) */
async function loadRosters(sessions: ReportSession[]): Promise<Map<string, Student[]>> {
  const ids = (kind: ReportSession["kind"]) =>
    sessions.filter((s) => s.kind === kind && s.sourceId).map((s) => s.sourceId as string)
  const [classIds, studyIds, clubIds] = [ids("CLASS"), ids("STUDY_GROUP"), ids("CLUB")]

  const [schedules, studySessions, clubSchedules] = await Promise.all([
    classIds.length
      ? prisma.schedule.findMany({
          where: { id: { in: classIds } },
          select: { id: true, class: { select: { students: { select: { student: { select: studentSelect } } } } } },
        })
      : Promise.resolve([]),
    studyIds.length
      ? prisma.studyGroupSession.findMany({
          where: { id: { in: studyIds } },
          select: { id: true, studyGroup: { select: { students: { select: { student: { select: studentSelect } } } } } },
        })
      : Promise.resolve([]),
    clubIds.length
      ? prisma.clubSchedule.findMany({
          where: { id: { in: clubIds } },
          select: {
            id: true,
            club: { select: { selections: { select: { student: { select: studentSelect } } } } },
            clubGroup: { select: { students: { select: { student: { select: studentSelect } } } } },
            exclusions: { select: { studentId: true } },
          },
        })
      : Promise.resolve([]),
  ])

  const map = new Map<string, Student[]>()
  for (const s of schedules) map.set(s.id, s.class?.students.map((m) => m.student) ?? [])
  for (const s of studySessions) map.set(s.id, s.studyGroup.students.map((m) => m.student))
  for (const s of clubSchedules) {
    const excluded = new Set(s.exclusions.map((e) => e.studentId))
    const raw = s.clubGroup ? s.clubGroup.students.map((m) => m.student) : s.club.selections.map((m) => m.student)
    map.set(s.id, raw.filter((st) => !excluded.has(st.id)))
  }
  return map
}

function sessionTitle(s: ReportSession, type: DailySheetType): string {
  if (type === "CLASS") return [s.subtitle, s.title].filter(Boolean).join(" · ")
  if (s.kind === "CLUB" && s.subtitle && s.subtitle !== "Kulüp") return `${s.title} (${s.subtitle})`
  return s.title
}

export async function buildDailyAttendanceWorkbook(params: { date: string; type: DailySheetType }) {
  const { date, type } = params
  const report = await buildAttendanceReport({ dateFrom: date, dateTo: date, kind: type === "CLASS" ? "CLASS" : "ETUT" })
  const sessions = report.sessions.filter((s) => s.date === date)
  const rosters = await loadRosters(sessions)

  const bySession = new Map<string, Map<string, { name: string; status: AttendanceStatus }>>()
  for (const r of report.records) {
    if (!bySession.has(r.sessionKey)) bySession.set(r.sessionKey, new Map())
    bySession.get(r.sessionKey)!.set(r.studentId, { name: r.studentName, status: r.status })
  }

  // Etüt: önce ÖÇG'ler sonra kulüpler, saat ve ada göre. Ders: sınıf, sonra saat.
  const cmp = (x: string, y: string) => x.localeCompare(y, "tr", { numeric: true })
  const kindOrder = (s: ReportSession) => (s.kind === "STUDY_GROUP" ? 0 : s.kind === "CLUB" ? 1 : 2)
  const sorted = [...sessions].sort((a, b) =>
    type === "CLASS"
      ? cmp(a.subtitle, b.subtitle) || a.startTime.localeCompare(b.startTime)
      : kindOrder(a) - kindOrder(b) || a.startTime.localeCompare(b.startTime) || cmp(sessionTitle(a, type), sessionTitle(b, type))
  )
  // Aynı başlık birden çok kez geçiyorsa (ör. aynı sınıfın iki matematik dersi) saat eklenir
  const titleCount = new Map<string, number>()
  for (const s of sorted) titleCount.set(sessionTitle(s, type), (titleCount.get(sessionTitle(s, type)) ?? 0) + 1)

  const columns: Column[] = sorted.map((s) => {
    const base = sessionTitle(s, type)
    const title = (titleCount.get(base) ?? 0) > 1 ? `${base} (${s.startTime})` : base
    const taken = bySession.get(s.key) ?? new Map<string, { name: string; status: AttendanceStatus }>()
    const students = new Map<string, string>()
    for (const st of (s.sourceId && rosters.get(s.sourceId)) || []) students.set(st.id, nameOf(st))
    for (const [id, r] of taken) if (!students.has(id)) students.set(id, r.name)
    const emptyStatus = s.taken ? "" : s.pending ? "" : "Alınmadı"
    const rows = [...students.entries()]
      .sort((a, b) => a[1].localeCompare(b[1], "tr"))
      .map(([id, name]) => {
        const r = taken.get(id)
        return r ? { name, status: STATUS_LABELS[r.status], fill: STATUS_FILL[r.status] } : { name, status: emptyStatus }
      })
    return { title, rows }
  })

  const [y, m, d] = date.split("-")
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay() || 7
  const dayLabel = `${d}.${m}.${y} ${DAY_NAMES[dow]}`

  const wb = new ExcelJS.Workbook()
  wb.creator = "Okul Yönetim Sistemi"
  const ws = wb.addWorksheet(dayLabel, { views: [{ state: "frozen", ySplit: 1 }] })
  const thin = { style: "thin" as const, color: { argb: "FFD1D5DB" } }
  const border = { top: thin, bottom: thin, left: thin, right: thin }

  columns.forEach((col, i) => {
    const nameCol = i * 3 + 1
    const statusCol = nameCol + 1
    ws.getColumn(nameCol).width = 26
    ws.getColumn(statusCol).width = 11
    ws.getColumn(nameCol + 2).width = 2

    ws.mergeCells(1, nameCol, 1, statusCol)
    const head = ws.getCell(1, nameCol)
    head.value = col.title
    head.font = { bold: true, color: { argb: "FFFFFFFF" } }
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }
    head.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    head.border = border

    col.rows.forEach((row, r) => {
      const nameCell = ws.getCell(r + 2, nameCol)
      const statusCell = ws.getCell(r + 2, statusCol)
      nameCell.value = row.name
      statusCell.value = row.status
      nameCell.border = border
      statusCell.border = border
      statusCell.alignment = { horizontal: "center" }
      if (row.fill) statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: row.fill } }
    })
  })
  ws.getRow(1).height = 32

  const buffer = Buffer.from(await wb.xlsx.writeBuffer())
  const label = type === "CLASS" ? "Ders" : "Etüt"
  return {
    buffer,
    filename: `${label} Yoklaması ${d}.${m}.${y} ${DAY_NAMES[dow]}.xlsx`,
    asciiFilename: `${type === "CLASS" ? "ders" : "etut"}-yoklamasi-${date}.xlsx`,
    sessionCount: columns.length,
  }
}
