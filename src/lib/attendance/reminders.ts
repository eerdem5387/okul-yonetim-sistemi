/**
 * Ders bitiminden sonra yoklaması alınmamış oturumlar için öğretmene anlık hatırlatma
 * (uygulama içi bildirim + mobil push). Ders, ÖÇG ve kulüp oturumlarını kapsar.
 *
 * - Tatil, hafta sonu, aksama ve onaylı izin günlerinde hatırlatma gitmez.
 * - Her oturum için günde en fazla bir kez gönderilir (duty_reminders tablosu, level = "lesson_end").
 * - Sorumluluk ayarlarında yoklama kuralı ya da hatırlatması kapalıysa çalışmaz.
 */
import { prisma } from "@/lib/prisma"
import { loadDutyContext } from "@/lib/duties/compute"
import { lessonExpectedOn, isoWeekday, type LessonSlot } from "@/lib/duties/pure"
import { isTeachingDay, keyToDate } from "@/lib/neredeyiz/calendar"
import { notifyStaff } from "@/lib/neredeyiz/notify"

/** Ders bitişinden kaç dakika sonra hatırlatılır */
export const REMIND_AFTER_MIN = 10
/** Bundan daha önce biten oturumlar için anlık hatırlatma yapılmaz (akşam sorumluluk özeti zaten var) */
const LOOKBACK_MIN = 4 * 60
const RULE = "attendance"
const LEVEL = "lesson_end"

type Candidate = {
  teacherId: string
  itemKey: string
  label: string
  startTime: string
  endTime: string
  /** Sınıf dersinde programa bağlanmadan alınmış yoklamayı eşlemek için */
  classId: string | null
  kind: "CLASS" | "STUDY_GROUP" | "CLUB"
  sourceId: string
}

export type AttendanceReminderResult = {
  today: string
  nowTime: string
  skipped?: string
  due: number
  alreadyTaken: number
  alreadySent: number
  sent: { teacherId: string; items: string[] }[]
}

function toMin(t: string): number {
  const [h, m] = t.split(":").map((x) => Number.parseInt(x, 10) || 0)
  return (h ?? 0) * 60 + (m ?? 0)
}

export async function runAttendanceReminders(opts: { now?: Date; dryRun?: boolean } = {}): Promise<AttendanceReminderResult> {
  const now = opts.now ?? new Date()
  const ctx = await loadDutyContext(now)
  const base = { due: 0, alreadyTaken: 0, alreadySent: 0, sent: [] as AttendanceReminderResult["sent"] }
  if (!ctx) return { today: "", nowTime: "", skipped: "Aktif eğitim yılı yok", ...base }
  const { today, nowTime, cal } = ctx
  const result: AttendanceReminderResult = { today, nowTime, ...base }

  const rule = ctx.rules.attendance
  if (!rule.enabled || !rule.remind) return { ...result, skipped: "Yoklama hatırlatması kapalı" }
  if (today < ctx.startDay) return { ...result, skipped: "Takip henüz başlamadı" }
  if (cal.startKey && today < cal.startKey) return { ...result, skipped: "Eğitim yılı başlamadı" }
  if (cal.endKey && today > cal.endKey) return { ...result, skipped: "Eğitim yılı bitti" }

  const nowMin = toMin(nowTime)
  const dow = isoWeekday(today)
  const inWindow = (endTime: string) => {
    const end = toMin(endTime)
    return end + REMIND_AFTER_MIN <= nowMin && end >= nowMin - LOOKBACK_MIN
  }

  const [schedules, studySessions, clubSchedules] = await Promise.all([
    prisma.schedule.findMany({
      where: { dayOfWeek: dow, isActive: true },
      select: {
        id: true,
        teacherId: true,
        classId: true,
        subjectId: true,
        subjectName: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        class: { select: { name: true, saturdayEnabled: true } },
      },
    }),
    prisma.studyGroupSession.findMany({
      where: { dayOfWeek: dow, isActive: true, studyGroup: { isActive: true } },
      select: {
        id: true,
        teacherId: true,
        startTime: true,
        endTime: true,
        studyGroup: { select: { name: true } },
      },
    }),
    prisma.clubSchedule.findMany({
      where: { dayOfWeek: dow, isActive: true },
      select: {
        id: true,
        instructorId: true,
        startTime: true,
        endTime: true,
        club: { select: { name: true, instructorId: true } },
        clubGroup: { select: { name: true } },
      },
    }),
  ])

  const candidates: Candidate[] = []
  for (const s of schedules) {
    if (!s.teacherId || !s.class || !inWindow(s.endTime)) continue
    const slot: LessonSlot = {
      scheduleId: s.id,
      classId: s.classId,
      className: s.class.name,
      subjectName: s.subjectName,
      subjectId: s.subjectId,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      saturdayEnabled: s.class.saturdayEnabled,
    }
    // İzin günleri aşağıda ayrıca elenir
    if (!lessonExpectedOn(cal, slot, today, s.teacherId, new Set())) continue
    candidates.push({
      teacherId: s.teacherId,
      itemKey: `att:${s.id}:${today}`,
      label: `${s.class.name} ${s.subjectName}`,
      startTime: s.startTime,
      endTime: s.endTime,
      classId: s.classId,
      kind: "CLASS",
      sourceId: s.id,
    })
  }
  for (const s of studySessions) {
    if (!s.teacherId || !inWindow(s.endTime)) continue
    if (!isTeachingDay(cal, today, { subjectId: "", classId: null, staffIds: [s.teacherId] })) continue
    candidates.push({
      teacherId: s.teacherId,
      itemKey: `sg:${s.id}:${today}`,
      label: `ÖÇG ${s.studyGroup.name}`,
      startTime: s.startTime,
      endTime: s.endTime,
      classId: null,
      kind: "STUDY_GROUP",
      sourceId: s.id,
    })
  }
  for (const s of clubSchedules) {
    const teacherId = s.instructorId ?? s.club.instructorId
    if (!teacherId || !inWindow(s.endTime)) continue
    if (!isTeachingDay(cal, today, { subjectId: "", classId: null, staffIds: [teacherId] })) continue
    const group = s.clubGroup?.name && s.clubGroup.name !== s.club.name ? ` · ${s.clubGroup.name}` : ""
    candidates.push({
      teacherId,
      itemKey: `club:${s.id}:${today}`,
      label: `Kulüp ${s.club.name}${group}`,
      startTime: s.startTime,
      endTime: s.endTime,
      classId: null,
      kind: "CLUB",
      sourceId: s.id,
    })
  }
  if (!candidates.length) return result

  const teacherIds = [...new Set(candidates.map((c) => c.teacherId))]
  const dayStart = new Date(keyToDate(today).getTime() - 12 * 3600_000)
  const dayEnd = new Date(keyToDate(today).getTime() + 36 * 3600_000)

  const [leaves, takenRows, sentRows] = await Promise.all([
    prisma.staffLeave.findMany({
      where: {
        staffId: { in: teacherIds },
        status: "APPROVED",
        startDate: { lte: keyToDate(today) },
        endDate: { gte: keyToDate(today) },
      },
      select: { staffId: true },
    }),
    prisma.attendance.findMany({
      where: {
        date: { gte: dayStart, lt: dayEnd },
        OR: [
          { scheduleId: { in: candidates.filter((c) => c.kind === "CLASS").map((c) => c.sourceId) } },
          { studyGroupSessionId: { in: candidates.filter((c) => c.kind === "STUDY_GROUP").map((c) => c.sourceId) } },
          { clubScheduleId: { in: candidates.filter((c) => c.kind === "CLUB").map((c) => c.sourceId) } },
          {
            kind: "CLASS",
            scheduleId: null,
            classId: { in: [...new Set(candidates.map((c) => c.classId).filter((x): x is string => !!x))] },
          },
        ],
      },
      select: { date: true, scheduleId: true, studyGroupSessionId: true, clubScheduleId: true, classId: true, startTime: true },
      distinct: ["scheduleId", "studyGroupSessionId", "clubScheduleId", "classId", "startTime", "date"],
    }),
    prisma.dutyReminder.findMany({
      where: { rule: RULE, level: LEVEL, staffId: { in: teacherIds }, itemKey: { in: candidates.map((c) => c.itemKey) } },
      select: { staffId: true, itemKey: true },
    }),
  ])

  const onLeave = new Set(leaves.map((l) => l.staffId))
  const taken = new Set<string>()
  for (const r of takenRows) {
    // Tarih aralığı geniş tutuldu; yalnızca bugünün kayıtları sayılır
    if (r.date.getTime() < keyToDate(today).getTime() - 4 * 3600_000) continue
    if (r.date.getTime() >= keyToDate(today).getTime() + 20 * 3600_000) continue
    if (r.scheduleId) taken.add(`s:${r.scheduleId}`)
    if (r.studyGroupSessionId) taken.add(`g:${r.studyGroupSessionId}`)
    if (r.clubScheduleId) taken.add(`c:${r.clubScheduleId}`)
    if (!r.scheduleId && r.classId) taken.add(`x:${r.classId}:${r.startTime}`)
  }
  const isTaken = (c: Candidate) =>
    c.kind === "CLASS"
      ? taken.has(`s:${c.sourceId}`) || (!!c.classId && taken.has(`x:${c.classId}:${c.startTime}`))
      : taken.has(`${c.kind === "STUDY_GROUP" ? "g" : "c"}:${c.sourceId}`)
  const sent = new Set(sentRows.map((r) => `${r.staffId}|${r.itemKey}`))

  const byTeacher = new Map<string, Candidate[]>()
  for (const c of candidates) {
    if (onLeave.has(c.teacherId)) continue
    result.due++
    if (isTaken(c)) {
      result.alreadyTaken++
      continue
    }
    if (sent.has(`${c.teacherId}|${c.itemKey}`)) {
      result.alreadySent++
      continue
    }
    byTeacher.set(c.teacherId, [...(byTeacher.get(c.teacherId) ?? []), c])
  }

  for (const [teacherId, list] of byTeacher) {
    list.sort((a, b) => a.startTime.localeCompare(b.startTime))
    const items = list.map((c) => `${c.label} (${c.startTime}–${c.endTime})`)
    result.sent.push({ teacherId, items })
    if (opts.dryRun) continue
    const message =
      list.length === 1
        ? `${items[0]} yoklaması alınmadı. Ders saati geçse de şimdi alabilirsiniz.`
        : `${list.length} oturumun yoklaması alınmadı: ${items.join(", ")}. Ders saati geçse de şimdi alabilirsiniz.`
    await notifyStaff({
      staffIds: [teacherId],
      type: "SORUMLULUK",
      title: "Yoklama alınmadı",
      message,
      priority: "HIGH",
      push: { kind: "duty", href: "/ogretmen/yoklama" },
    })
    await prisma.dutyReminder.createMany({
      data: list.map((c) => ({ staffId: teacherId, rule: RULE, itemKey: c.itemKey, level: LEVEL, channel: "push" })),
      skipDuplicates: true,
    })
  }

  return result
}
