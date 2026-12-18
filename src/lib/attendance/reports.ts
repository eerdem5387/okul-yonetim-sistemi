import type { AttendanceKind, AttendanceStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { formatClubGradeLevels } from "@/lib/club-grade-levels"
import { isLateEntry, sessionEndMs } from "./late"

/**
 * Yoklamalar takip raporu: seçilen tarih aralığında programa göre yapılması gereken
 * oturumlar (ders / ÖÇG / kulüp) ile alınmış yoklamaları eşleştirir.
 * "Planlanan" oturumlar bugünkü programdan türetilir (haftanın günü + aktif kayıt,
 * o tarihten önce oluşturulmuş). Tatiller (resmi, yarıyıl, ara) planlanandan düşülür.
 */

export type ReportKindFilter = "ETUT" | "ALL" | AttendanceKind

export const REPORT_KIND_OPTIONS: { id: ReportKindFilter; label: string }[] = [
  { id: "ETUT", label: "ÖÇG + Kulüp" },
  { id: "STUDY_GROUP", label: "ÖÇG" },
  { id: "CLUB", label: "Kulüp" },
  { id: "CLASS", label: "Ders" },
  { id: "ALL", label: "Tümü" },
]

export const KIND_LABELS: Record<AttendanceKind, string> = {
  CLASS: "Ders",
  STUDY_GROUP: "ÖÇG",
  CLUB: "Kulüp",
}

export const STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: "Geldi",
  ABSENT: "Gelmedi",
  LATE: "Geç kaldı",
  EXCUSED: "İzinli",
}

export const MAX_RANGE_DAYS = 186

/** Türkiye sabit UTC+3 (2016'dan beri yaz saati yok) */
const TR_OFFSET = "+03:00"
const NO_SCHOOL_HOLIDAYS = new Set(["RESMI_TATIL", "YARILYIL_TATILI", "ARA_TATIL"])

export type StatusCounts = { PRESENT: number; ABSENT: number; LATE: number; EXCUSED: number; total: number }

export type ReportSession = {
  key: string
  date: string
  dayOfWeek: number
  kind: AttendanceKind
  sourceId: string | null
  title: string
  subtitle: string
  startTime: string
  endTime: string
  room: string | null
  teacherId: string | null
  teacherName: string
  planned: boolean
  taken: boolean
  /** Bugün ve henüz bitmedi — "alınmadı" sayılmaz */
  pending: boolean
  rosterCount: number | null
  counts: StatusCounts
  enteredAt: string | null
  updatedAt: string | null
  /** Ders bitişinden 30 dk sonra veya daha geç girildi */
  enteredLate: boolean
}

export type ReportRecord = {
  id: string
  sessionKey: string
  date: string
  kind: AttendanceKind
  startTime: string
  endTime: string
  sessionTitle: string
  teacherName: string
  studentId: string
  studentName: string
  grade: string
  status: AttendanceStatus
  note: string | null
}

export type ReportHoliday = { name: string; startDate: string; endDate: string }

export type AttendanceReport = {
  dateFrom: string
  dateTo: string
  kind: ReportKindFilter
  sessions: ReportSession[]
  records: ReportRecord[]
  teachers: { id: string; name: string }[]
  holidays: ReportHoliday[]
}

export function istanbulToday(now = new Date()): string {
  return new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10)
}

export function isValidDateStr(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
}

function addDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000)
}

/** 1=Pazartesi … 7=Pazar */
function isoDayOfWeek(dateStr: string): number {
  const js = new Date(`${dateStr}T00:00:00Z`).getUTCDay()
  return js === 0 ? 7 : js
}

/**
 * Yoklama tarihi sunucu saat dilimine göre gün başı olarak yazılıyor (UTC sunucuda 00:00Z,
 * TR saatindeki makinede önceki gün 21:00Z). +12 saat kaydırıp gün almak her ikisini doğru eşler.
 */
function attendanceDateKey(d: Date): string {
  return new Date(d.getTime() + 12 * 3600_000).toISOString().slice(0, 10)
}

function emptyCounts(): StatusCounts {
  return { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: 0 }
}

function fullName(p: { firstName: string; lastName: string } | null | undefined): string {
  return p ? `${p.firstName} ${p.lastName}`.trim() : "—"
}

function kindsFor(filter: ReportKindFilter): AttendanceKind[] {
  if (filter === "ALL") return ["CLASS", "STUDY_GROUP", "CLUB"]
  if (filter === "ETUT") return ["STUDY_GROUP", "CLUB"]
  return [filter]
}

export function parseKindFilter(raw: string | null | undefined): ReportKindFilter {
  const v = String(raw || "").toUpperCase()
  return (REPORT_KIND_OPTIONS.find((o) => o.id === v)?.id ?? "ETUT") as ReportKindFilter
}

export async function buildAttendanceReport(params: {
  dateFrom: string
  dateTo: string
  kind: ReportKindFilter
  teacherId?: string | null
}): Promise<AttendanceReport> {
  const { dateFrom, kind } = params
  const today = istanbulToday()
  // Gelecek günler için "alınmadı" üretmeyelim
  const dateTo = params.dateTo > today ? today : params.dateTo
  const kinds = kindsFor(kind)
  const teacherId = params.teacherId || null

  const rangeStart = new Date(`${dateFrom}T00:00:00.000Z`)
  rangeStart.setUTCHours(rangeStart.getUTCHours() - 4)
  const rangeEnd = new Date(`${addDays(dateTo, 1)}T00:00:00.000Z`)
  rangeEnd.setUTCHours(rangeEnd.getUTCHours() - 4)
  const createdCutoff = new Date(`${addDays(dateTo, 1)}T00:00:00${TR_OFFSET}`)

  const dates: string[] = []
  if (dateFrom <= dateTo) {
    for (let d = dateFrom; d <= dateTo; d = addDays(d, 1)) dates.push(d)
  }
  const daySet = new Set(dates.map(isoDayOfWeek))
  const dayList = [...daySet]

  const [holidays, schedules, studySessions, clubSchedules, attendances] = await Promise.all([
    prisma.holiday.findMany({
      where: {
        startDate: { lt: new Date(`${addDays(dateTo, 1)}T00:00:00Z`) },
        endDate: { gte: new Date(`${dateFrom}T00:00:00Z`) },
      },
      select: { name: true, type: true, startDate: true, endDate: true },
    }),
    kinds.includes("CLASS")
      ? prisma.schedule.findMany({
          where: {
            isActive: true,
            dayOfWeek: { in: dayList },
            createdAt: { lt: createdCutoff },
            ...(teacherId ? { teacherId } : {}),
          },
          select: {
            id: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true,
            room: true,
            subjectName: true,
            createdAt: true,
            teacher: { select: { id: true, firstName: true, lastName: true } },
            class: { select: { id: true, name: true, _count: { select: { students: true } } } },
          },
        })
      : Promise.resolve([]),
    kinds.includes("STUDY_GROUP")
      ? prisma.studyGroupSession.findMany({
          where: {
            isActive: true,
            dayOfWeek: { in: dayList },
            createdAt: { lt: createdCutoff },
            studyGroup: { isActive: true },
            ...(teacherId ? { teacherId } : {}),
          },
          select: {
            id: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true,
            room: true,
            topic: true,
            createdAt: true,
            teacher: { select: { id: true, firstName: true, lastName: true } },
            studyGroup: {
              select: { name: true, gradeLevels: true, _count: { select: { students: true } } },
            },
          },
        })
      : Promise.resolve([]),
    kinds.includes("CLUB")
      ? prisma.clubSchedule.findMany({
          where: {
            isActive: true,
            dayOfWeek: { in: dayList },
            createdAt: { lt: createdCutoff },
            ...(teacherId
              ? { OR: [{ instructorId: teacherId }, { instructorId: null, club: { instructorId: teacherId } }] }
              : {}),
          },
          select: {
            id: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true,
            room: true,
            createdAt: true,
            instructor: { select: { id: true, firstName: true, lastName: true } },
            club: {
              select: {
                name: true,
                instructor: { select: { id: true, firstName: true, lastName: true } },
                _count: { select: { selections: true } },
              },
            },
            clubGroup: { select: { name: true, _count: { select: { students: true } } } },
            _count: { select: { exclusions: true } },
          },
        })
      : Promise.resolve([]),
    prisma.attendance.findMany({
      where: {
        kind: { in: kinds },
        date: { gte: rangeStart, lt: rangeEnd },
        ...(teacherId ? { teacherId } : {}),
      },
      select: {
        id: true,
        kind: true,
        date: true,
        scheduleId: true,
        studyGroupSessionId: true,
        clubScheduleId: true,
        classId: true,
        lessonName: true,
        startTime: true,
        endTime: true,
        status: true,
        note: true,
        createdAt: true,
        updatedAt: true,
        teacher: { select: { id: true, firstName: true, lastName: true } },
        student: { select: { id: true, firstName: true, lastName: true, grade: true } },
        class: { select: { name: true } },
        schedule: { select: { subjectName: true, room: true } },
        studyGroupSession: {
          select: { topic: true, room: true, studyGroup: { select: { name: true, gradeLevels: true } } },
        },
        clubSchedule: {
          select: { room: true, club: { select: { name: true } }, clubGroup: { select: { name: true } } },
        },
      },
    }),
  ])

  const holidayDays = new Set<string>()
  const holidayList: ReportHoliday[] = []
  for (const h of holidays) {
    if (!NO_SCHOOL_HOLIDAYS.has(h.type)) continue
    const s = attendanceDateKey(h.startDate)
    const e = attendanceDateKey(h.endDate)
    holidayList.push({ name: h.name, startDate: s, endDate: e })
    for (const d of dates) if (d >= s && d <= e) holidayDays.add(d)
  }

  const sessions = new Map<string, ReportSession>()
  const teacherMap = new Map<string, string>()

  const addPlanned = (
    date: string,
    base: Omit<ReportSession, "key" | "date" | "planned" | "taken" | "pending" | "counts" | "enteredAt" | "updatedAt" | "enteredLate">
  ) => {
    const key = `${date}|${base.kind}|${base.sourceId}`
    sessions.set(key, {
      ...base,
      key,
      date,
      planned: true,
      taken: false,
      pending: false,
      counts: emptyCounts(),
      enteredAt: null,
      updatedAt: null,
      enteredLate: false,
    })
    if (base.teacherId) teacherMap.set(base.teacherId, base.teacherName)
  }

  for (const date of dates) {
    if (holidayDays.has(date)) continue
    const dow = isoDayOfWeek(date)
    const dayEnd = new Date(`${addDays(date, 1)}T00:00:00${TR_OFFSET}`)
    for (const s of schedules) {
      if (s.dayOfWeek !== dow || s.createdAt >= dayEnd) continue
      addPlanned(date, {
        dayOfWeek: dow,
        kind: "CLASS",
        sourceId: s.id,
        title: s.subjectName,
        subtitle: s.class?.name ?? "",
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room,
        teacherId: s.teacher.id,
        teacherName: fullName(s.teacher),
        rosterCount: s.class?._count.students ?? null,
      })
    }
    for (const s of studySessions) {
      if (s.dayOfWeek !== dow || s.createdAt >= dayEnd) continue
      addPlanned(date, {
        dayOfWeek: dow,
        kind: "STUDY_GROUP",
        sourceId: s.id,
        title: s.studyGroup.name,
        subtitle: [formatClubGradeLevels(s.studyGroup.gradeLevels), s.topic].filter(Boolean).join(" · "),
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room,
        teacherId: s.teacher.id,
        teacherName: fullName(s.teacher),
        rosterCount: s.studyGroup._count.students,
      })
    }
    for (const s of clubSchedules) {
      if (s.dayOfWeek !== dow || s.createdAt >= dayEnd) continue
      const teacher = s.instructor ?? s.club.instructor
      const roster = s.clubGroup ? s.clubGroup._count.students : s.club._count.selections
      addPlanned(date, {
        dayOfWeek: dow,
        kind: "CLUB",
        sourceId: s.id,
        title: s.club.name,
        subtitle: s.clubGroup && s.clubGroup.name !== s.club.name ? s.clubGroup.name : "Kulüp",
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room,
        teacherId: teacher?.id ?? null,
        teacherName: fullName(teacher),
        rosterCount: Math.max(0, roster - s._count.exclusions),
      })
    }
  }

  const records: ReportRecord[] = []
  for (const a of attendances) {
    const date = attendanceDateKey(a.date)
    if (date < dateFrom || date > dateTo) continue
    const sourceId =
      a.kind === "CLASS" ? a.scheduleId : a.kind === "STUDY_GROUP" ? a.studyGroupSessionId : a.clubScheduleId
    const key = sourceId
      ? `${date}|${a.kind}|${sourceId}`
      : `${date}|${a.kind}|x:${a.classId ?? ""}:${a.startTime}:${a.lessonName}`

    let s = sessions.get(key)
    if (!s) {
      let title = a.lessonName
      let subtitle = ""
      if (a.kind === "CLASS") {
        title = a.schedule?.subjectName ?? a.lessonName
        subtitle = a.class?.name ?? ""
      } else if (a.kind === "STUDY_GROUP" && a.studyGroupSession) {
        title = a.studyGroupSession.studyGroup.name
        subtitle = [formatClubGradeLevels(a.studyGroupSession.studyGroup.gradeLevels), a.studyGroupSession.topic]
          .filter(Boolean)
          .join(" · ")
      } else if (a.kind === "CLUB" && a.clubSchedule) {
        title = a.clubSchedule.club.name
        const g = a.clubSchedule.clubGroup?.name
        subtitle = g && g !== title ? g : "Kulüp"
      }
      s = {
        key,
        date,
        dayOfWeek: isoDayOfWeek(date),
        kind: a.kind,
        sourceId: sourceId ?? null,
        title,
        subtitle,
        startTime: a.startTime,
        endTime: a.endTime,
        room: a.schedule?.room ?? a.studyGroupSession?.room ?? a.clubSchedule?.room ?? null,
        teacherId: a.teacher.id,
        teacherName: fullName(a.teacher),
        planned: false,
        taken: false,
        pending: false,
        rosterCount: null,
        counts: emptyCounts(),
        enteredAt: null,
        updatedAt: null,
        enteredLate: false,
      }
      sessions.set(key, s)
    }
    s.taken = true
    // Yoklamayı fiilen alan kişi (yerine giren öğretmen olabilir)
    s.teacherId = a.teacher.id
    s.teacherName = fullName(a.teacher)
    teacherMap.set(a.teacher.id, s.teacherName)
    s.counts[a.status]++
    s.counts.total++
    const created = a.createdAt.toISOString()
    const updated = a.updatedAt.toISOString()
    if (!s.enteredAt || created < s.enteredAt) s.enteredAt = created
    if (!s.updatedAt || updated > s.updatedAt) s.updatedAt = updated

    records.push({
      id: a.id,
      sessionKey: key,
      date,
      kind: a.kind,
      startTime: a.startTime,
      endTime: a.endTime,
      sessionTitle: s.title,
      teacherName: s.teacherName,
      studentId: a.student.id,
      studentName: fullName(a.student),
      grade: a.student.grade,
      status: a.status,
      note: a.note,
    })
  }

  const nowMs = Date.now()
  for (const s of sessions.values()) {
    const end = sessionEndMs(s.date, s.endTime)
    if (Number.isNaN(end)) continue
    if (!s.taken && end > nowMs) s.pending = true
    if (s.enteredAt) s.enteredLate = isLateEntry(s.date, s.endTime, s.enteredAt)
  }

  const sessionList = [...sessions.values()].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      a.startTime.localeCompare(b.startTime) ||
      a.title.localeCompare(b.title, "tr")
  )
  records.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      a.startTime.localeCompare(b.startTime) ||
      a.sessionTitle.localeCompare(b.sessionTitle, "tr") ||
      a.studentName.localeCompare(b.studentName, "tr")
  )

  return {
    dateFrom,
    dateTo,
    kind,
    sessions: sessionList,
    records,
    teachers: [...teacherMap.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "tr")),
    holidays: holidayList,
  }
}
