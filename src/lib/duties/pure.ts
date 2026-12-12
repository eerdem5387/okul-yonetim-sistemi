/**
 * Sorumluluk takibinin saf hesapları (veritabanısız; birim testli).
 */
import { addDays, calendarDaysBetween, isTeachingDay, type SchoolCalendar } from "@/lib/neredeyiz/calendar"
import type { DutyStatus } from "./rules"

export type LessonSlot = {
  scheduleId: string
  classId: string
  className: string
  subjectName: string
  subjectId: string | null
  dayOfWeek: number // 1 = Pazartesi … 7 = Pazar
  startTime: string // "09:00"
  endTime: string
  saturdayEnabled: boolean
}

export type ExpectedLesson = LessonSlot & { day: string }

/** "YYYY-MM-DD" → 1 (Pazartesi) … 7 (Pazar) */
export function isoWeekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number)
  const w = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()
  return w === 0 ? 7 : w
}

/** O gün o derste yoklama bekleniyor mu? (tatil, aksama, hafta sonu, izin) */
export function lessonExpectedOn(
  cal: SchoolCalendar,
  slot: LessonSlot,
  day: string,
  teacherId: string,
  leaveDays: Set<string>
): boolean {
  if (isoWeekday(day) !== slot.dayOfWeek) return false
  if (leaveDays.has(day)) return false
  if (cal.startKey && day < cal.startKey) return false
  if (cal.endKey && day > cal.endKey) return false
  const scope = { subjectId: slot.subjectId ?? "", classId: slot.classId, staffIds: [teacherId] }
  // Cumartesi dersi olan sınıflarda hafta sonu kuralı cumartesiyi engellemez; tatil/aksama yine geçerli
  if (slot.dayOfWeek === 6 && slot.saturdayEnabled) {
    const cal2: SchoolCalendar = { ...cal, weekendDays: new Set([...cal.weekendDays].filter((d) => d !== 6)) }
    return isTeachingDay(cal2, day, scope)
  }
  return isTeachingDay(cal, day, scope)
}

/** [fromDay, toDay] aralığında beklenen dersler */
export function expectedLessons(
  cal: SchoolCalendar,
  slots: LessonSlot[],
  fromDay: string,
  toDay: string,
  teacherId: string,
  leaveDays: Set<string>
): ExpectedLesson[] {
  const out: ExpectedLesson[] = []
  for (let day = fromDay; day <= toDay; day = addDays(day, 1)) {
    for (const s of slots) if (lessonExpectedOn(cal, s, day, teacherId, leaveDays)) out.push({ ...s, day })
  }
  return out
}

/** Ders bitişi + tolerans geçti mi? (now: İstanbul "YYYY-MM-DD" ve "HH:MM") */
export function lessonDue(lesson: { day: string; endTime: string }, nowDay: string, nowTime: string, graceHours: number): boolean {
  if (lesson.day < nowDay) return true
  if (lesson.day > nowDay) return false
  const [h, m] = lesson.endTime.split(":").map(Number)
  const dueMin = (h ?? 0) * 60 + (m ?? 0) + Math.round(graceHours * 60)
  const [nh, nm] = nowTime.split(":").map(Number)
  return (nh ?? 0) * 60 + (nm ?? 0) >= dueMin
}

/** Dönemin ne kadarı geçti (0–100) */
export function termProgressPct(termStart: string, termEnd: string, today: string): number {
  const total = calendarDaysBetween(termStart, termEnd)
  if (total <= 0) return 100
  const passed = calendarDaysBetween(termStart, today)
  return Math.max(0, Math.min(100, Math.round((passed / total) * 100)))
}

/**
 * Kapsama kuralları (görüş, veli görüşmesi): beklenen sayının ne kadarı tamam ve dönemin ne kadarı geçti.
 * Dönem ilerledikçe beklenen kapsama artar; eşiklerde hatırlatma / uyarı.
 */
export function coverageStatus(done: number, expected: number, progressPct: number, remindAtPct: number, warnAtPct: number): DutyStatus {
  if (expected === 0) return "none"
  if (done >= expected) return "ok"
  const coverage = (done / expected) * 100
  if (progressPct >= warnAtPct) return coverage >= 90 ? "soon" : "critical"
  if (progressPct >= remindAtPct) return coverage >= progressPct ? "ok" : "late"
  return coverage >= progressPct ? "ok" : "soon"
}

/** Sayım kuralları: eksik yoksa tamam; eksik varsa kaç tanesinin gecikmede olduğuna göre */
export function countStatus(missing: number, critical: number): DutyStatus {
  if (critical > 0) return "critical"
  if (missing > 0) return "late"
  return "ok"
}

/** Sınıfa son ödev verilen günden bu yana geçen gün; hiç yoksa null */
export function daysSince(lastDay: string | null, today: string): number | null {
  return lastDay ? calendarDaysBetween(lastDay, today) : null
}

/** Uyum yüzdesi */
export function compliancePct(done: number, expected: number): number | null {
  return expected > 0 ? Math.round((Math.min(done, expected) / expected) * 100) : null
}

/** "YYYY-Www" (ISO hafta) — haftalık hatırlatma anahtarı */
export function isoWeekKey(day: string): string {
  const [y, m, d] = day.split("-").map(Number)
  const date = new Date(Date.UTC(y!, m! - 1, d!))
  const dayNum = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`
}
