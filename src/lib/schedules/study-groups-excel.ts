import { formatClubGradeLevels } from "@/lib/club-grade-levels"
import { DAY_NAMES } from "@/lib/schedules/lesson-slots"
import { isoDateTR } from "@/lib/dates"

type Person = { firstName: string; lastName: string }

export type ExportStudyGroup = {
  name: string
  gradeLevels: number[]
  notes: string | null
  students: Array<{ student: Person & { grade: string } }>
  sessions: Array<{
    dayOfWeek: number
    startTime: string
    endTime: string
    room: string | null
    topic: string
    teacher: Person
  }>
}

const fullName = (p: Person) => `${p.firstName} ${p.lastName}`.trim()
const collator = new Intl.Collator("tr", { numeric: true })

const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } } as const
const ZEBRA_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } } as const
const BORDER = { style: "thin", color: { argb: "FFCBD5E1" } } as const

/**
 * ÖÇG'leri Excel çalışma kitabına aktarır:
 * 1) "ÖÇG'ler": her grup tek satır — düzey, program ve öğrenci listesi bir arada
 * 2) "Program": her etüt bir satır (filtrelenebilir)
 * 3) "Öğrenciler": her öğrenci bir satır (filtrelenebilir)
 */
export async function buildStudyGroupsWorkbook(groups: ExportStudyGroup[], scopeNote?: string) {
  const ExcelJS = (await import("exceljs")).default
  const wb = new ExcelJS.Workbook()
  wb.creator = "Okul Yönetim Sistemi"
  wb.created = new Date()

  const sorted = [...groups].sort((a, b) => collator.compare(a.name, b.name))
  const prepared = sorted.map((g) => ({
    name: g.name,
    level: formatClubGradeLevels(g.gradeLevels),
    notes: g.notes?.trim() || "",
    sessions: [...g.sessions].sort(
      (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
    ),
    students: g.students
      .map((m) => m.student)
      .sort((a, b) => collator.compare(fullName(a), fullName(b))),
  }))

  const styleSheet = (
    ws: import("exceljs").Worksheet,
    title: string,
    headers: string[],
    widths: number[]
  ) => {
    ws.columns = widths.map((width) => ({ width }))
    const titleRow = ws.addRow([title])
    ws.mergeCells(1, 1, 1, headers.length)
    titleRow.font = { bold: true, size: 14, color: { argb: "FF0F172A" } }
    titleRow.height = 24
    const sub = ws.addRow([
      `${prepared.length} grup · ${new Date().toLocaleDateString("tr-TR")}${scopeNote ? ` · ${scopeNote}` : ""}`,
    ])
    ws.mergeCells(2, 1, 2, headers.length)
    sub.font = { size: 10, color: { argb: "FF64748B" } }
    const head = ws.addRow(headers)
    head.height = 22
    head.eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } }
      c.fill = HEADER_FILL
      c.alignment = { vertical: "middle", horizontal: "left" }
      c.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER }
    })
    ws.views = [{ state: "frozen", ySplit: 3 }]
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: headers.length } }
    ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
  }

  const finishRow = (row: import("exceljs").Row, zebra: boolean) => {
    row.eachCell({ includeEmpty: true }, (c) => {
      c.alignment = { vertical: "top", wrapText: true }
      c.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER }
      if (zebra) c.fill = ZEBRA_FILL
    })
  }

  // 1) Genel görünüm
  const overview = wb.addWorksheet("ÖÇG'ler")
  styleSheet(
    overview,
    "Özel Çalışma Grupları (ÖÇG)",
    ["No", "ÖÇG adı", "Sınıf düzeyi", "Öğrenci", "Program (gün · saat · konu · öğretmen · derslik)", "Öğrenci listesi", "Not"],
    [5, 28, 16, 9, 62, 38, 24]
  )
  prepared.forEach((g, i) => {
    const program = g.sessions.length
      ? g.sessions
          .map((s) =>
            [`${DAY_NAMES[s.dayOfWeek]} ${s.startTime}–${s.endTime}`, s.topic, fullName(s.teacher), s.room]
              .filter((x) => x && String(x).trim())
              .join(" · ")
          )
          .join("\n")
      : "Program atanmadı"
    const list = g.students.length
      ? g.students.map((s, n) => `${n + 1}. ${fullName(s)} (${s.grade})`).join("\n")
      : "Öğrenci yok"
    const row = overview.addRow([i + 1, g.name, g.level, g.students.length, program, list, g.notes])
    finishRow(row, i % 2 === 1)
    row.getCell(2).font = { bold: true }
    row.getCell(1).alignment = { vertical: "top", horizontal: "center" }
    row.getCell(4).alignment = { vertical: "top", horizontal: "center" }
  })

  // 2) Program — her etüt bir satır
  const program = wb.addWorksheet("Program")
  styleSheet(program, "ÖÇG programı", ["ÖÇG adı", "Sınıf düzeyi", "Gün", "Saat", "Konu", "Öğretmen", "Derslik"], [28, 16, 12, 13, 34, 22, 20])
  let zebra = false
  for (const g of prepared) {
    if (g.sessions.length === 0) continue
    zebra = !zebra
    for (const s of g.sessions) {
      finishRow(
        program.addRow([g.name, g.level, DAY_NAMES[s.dayOfWeek], `${s.startTime}–${s.endTime}`, s.topic, fullName(s.teacher), s.room ?? ""]),
        zebra
      )
    }
  }

  // 3) Öğrenciler — her öğrenci bir satır
  const students = wb.addWorksheet("Öğrenciler")
  styleSheet(students, "ÖÇG öğrenci listeleri", ["ÖÇG adı", "Sınıf düzeyi", "Sıra", "Öğrenci", "Sınıfı"], [28, 16, 7, 28, 10])
  zebra = false
  for (const g of prepared) {
    if (g.students.length === 0) continue
    zebra = !zebra
    g.students.forEach((s, n) => {
      const row = students.addRow([g.name, g.level, n + 1, fullName(s), s.grade])
      finishRow(row, zebra)
      row.getCell(3).alignment = { vertical: "top", horizontal: "center" }
    })
  }

  return wb
}

export function studyGroupsExcelFilename() {
  return `ogc-gruplari-${isoDateTR()}.xlsx`
}

/** Tarayıcıda oluşturur ve indirir (web ÖÇG paneli). Mobil `/api/study-groups/export` kullanır. */
export async function downloadStudyGroupsExcel(groups: ExportStudyGroup[], scopeNote?: string) {
  const wb = await buildStudyGroupsWorkbook(groups, scopeNote)
  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = studyGroupsExcelFilename()
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
