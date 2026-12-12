/**
 * Sorumluluk takibi: bir personelin kurallarını veritabanından hesaplar.
 *
 * Öğretmen kuralları (ders programında dersi olan herkes): yoklama, ödev, Neredeyiz, öğrenci görüşü.
 * Rehberlik kuralları (Class.counselorId ile sorumlu sınıfı olan ya da rehberlik bölümündeki herkes):
 * veli görüşmesi, erken uyarı takibi, sınav sonuçları, öğrenci görüşü.
 */
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { addDays, dayKey, keyToDate, loadSchoolCalendar, todayKey, type SchoolCalendar } from "@/lib/neredeyiz/calendar"
import { evaluateSubjectTopics, loadTeacherSubjects, classLabel } from "@/lib/neredeyiz/teacher-view"
import { loadYearContexts } from "@/lib/neredeyiz/weeks"
import { getAppSetting, setAppSetting } from "@/lib/settings/app-settings"
import { loadRiskForStudents } from "@/lib/students/risk"
import {
  compliancePct,
  coverageStatus,
  countStatus,
  daysSince,
  expectedLessons,
  lessonDue,
  termProgressPct,
  type LessonSlot,
} from "./pure"
import {
  DEFAULT_DUTY_RULES,
  DUTY_RULE_LABELS,
  DUTY_SETTINGS_KEY,
  mergeDutyRules,
  type DutyRuleKey,
  type DutyRulesSettings,
  type DutyStatus,
} from "./rules"

export type DutyMissingItem = {
  /** Hatırlatma tekrarını önleyen kalıcı anahtar */
  key: string
  label: string
  detail?: string
  day?: string
  /** remind: kişiye hatırlat; critical: yöneticiye de bildir */
  severity: "remind" | "critical"
  href?: string
}

export type DutyRuleResult = {
  rule: DutyRuleKey
  label: string
  expected: number
  done: number
  pct: number | null
  status: DutyStatus
  /** Ölçülen dönem (ör. "1. dönem, 15 Eyl – bugün") */
  window: string
  summary: string
  /** Açık (bekleyen) iş sayısı; liste en fazla 50 kalem gösterir */
  open: number
  /** Hatırlatma zamanı gelmedi (ör. dönem başında görüş kapsaması); panoda görünür, bildirilmez */
  quiet?: boolean
  missing: DutyMissingItem[]
}

export type DutyContext = {
  today: string
  /** Takibin başladığı gün (özellik açıldığında yazılır); bundan önceki eksikler sayılmaz */
  startDay: string
  nowTime: string // HH:MM İstanbul
  year: { id: string; name: string; startKey: string; endKey: string }
  term: { label: string; startKey: string; endKey: string }
  /** Dönemin gerçek başlangıcı (takip başlangıcıyla kırpılmamış; geçmiş görünümleri için) */
  termStartRaw: string
  cal: SchoolCalendar
  rules: DutyRulesSettings
  /** Neredeyiz yıl bağlamı (personel başına yeniden yüklenmesin) */
  yearContext?: YearContextValue
}

type YearContextValue = Awaited<ReturnType<typeof loadYearContexts>> extends Map<string, infer V> ? V : never

export type StaffDutyReport = {
  staff: { id: string; firstName: string; lastName: string; department: string }
  roles: { teacher: boolean; counselor: boolean }
  results: DutyRuleResult[]
}

const MAX_MISSING = 50
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hour12: false })

function fmtDay(key: string): string {
  return keyToDate(key).toLocaleDateString("tr-TR", { day: "numeric", month: "short", weekday: "short", timeZone: "UTC" })
}

/** Aktif yıl, dönem, takvim ve kural ayarları. Aktif yıl yoksa null. */
export async function loadDutyContext(now: Date = new Date()): Promise<DutyContext | null> {
  const year = await prisma.academicYear.findFirst({
    where: { isActive: true },
    select: { id: true, name: true, startDate: true, endDate: true, term1Start: true, term1End: true, term2Start: true, term2End: true },
  })
  if (!year?.startDate || !year.endDate) return null
  const today = todayKey(now)
  const startKey = dayKey(year.startDate)
  const endKey = dayKey(year.endDate)
  let term = { label: "Eğitim yılı", startKey, endKey }
  if (year.term1Start && year.term1End && year.term2Start && year.term2End) {
    const t1 = { label: "1. dönem", startKey: dayKey(year.term1Start), endKey: dayKey(year.term1End) }
    const t2 = { label: "2. dönem", startKey: dayKey(year.term2Start), endKey: dayKey(year.term2End) }
    term = today >= t2.startKey ? t2 : t1
  }
  const [cal, saved, meta, yearContexts] = await Promise.all([
    loadSchoolCalendar(year.id),
    getAppSetting(DUTY_SETTINGS_KEY, DEFAULT_DUTY_RULES as unknown as Record<string, unknown>),
    getAppSetting(DUTY_META_KEY, { startDay: "" }),
    loadYearContexts([year.id]),
  ])
  // Takip başlangıcı: kayıtlı gün (yoksa bugün) ile dönem başının geç olanı
  const startDay = meta.startDay && /^\d{4}-\d{2}-\d{2}$/.test(meta.startDay) ? meta.startDay : today
  const termStartRaw = term.startKey
  if (term.startKey < startDay) term = { ...term, startKey: startDay }
  return {
    today,
    startDay,
    termStartRaw,
    yearContext: yearContexts.get(year.id),
    nowTime: timeFmt.format(now),
    year: { id: year.id, name: year.name, startKey, endKey },
    term,
    cal,
    rules: mergeDutyRules(saved),
  }
}

export const DUTY_META_KEY = "duties.meta"

/** Takip başlangıç gününü bir kez yazar (cron ilk çalıştığında). */
export async function ensureDutyStartDay(today: string): Promise<string> {
  const meta = await getAppSetting(DUTY_META_KEY, { startDay: "" })
  if (meta.startDay) return meta.startDay
  await setAppSetting(DUTY_META_KEY, { startDay: today }, null)
  return today
}

/** Ölçüm aralığının sonu: bugün ya da dönem sonu (hangisi önceyse) */
function windowEnd(ctx: DutyContext): string {
  return ctx.today < ctx.term.endKey ? ctx.today : ctx.term.endKey
}

function windowLabel(ctx: DutyContext): string {
  return `${ctx.term.label}, ${fmtDay(ctx.term.startKey)} – ${ctx.today <= ctx.term.endKey ? "bugün" : fmtDay(ctx.term.endKey)}`
}

async function activeStudentsOf(classIds: string[]) {
  if (!classIds.length) return []
  return prisma.classStudent.findMany({
    where: { classId: { in: classIds }, student: { leftAt: null, preEnrollment: false } },
    select: { classId: true, student: { select: { id: true, firstName: true, lastName: true } } },
  })
}

async function leaveDaysOf(staffId: string, fromKey: string, toKey: string): Promise<Set<string>> {
  const leaves = await prisma.staffLeave.findMany({
    where: { staffId, status: "APPROVED", startDate: { lte: keyToDate(toKey) }, endDate: { gte: keyToDate(fromKey) } },
    select: { startDate: true, endDate: true },
  })
  const days = new Set<string>()
  for (const l of leaves) {
    for (let k = dayKey(l.startDate); k <= dayKey(l.endDate); k = addDays(k, 1)) days.add(k)
  }
  return days
}

// ── Öğretmen kuralları ───────────────────────────────────────────────────────────────

async function attendanceRule(ctx: DutyContext, staffId: string, slots: LessonSlot[]): Promise<DutyRuleResult> {
  const cfg = ctx.rules.attendance.params
  const from = ctx.term.startKey
  const to = windowEnd(ctx)
  const leaves = await leaveDaysOf(staffId, from, to)
  const due = expectedLessons(ctx.cal, slots, from, to, staffId, leaves).filter((l) =>
    lessonDue(l, ctx.today, ctx.nowTime, cfg.graceHours ?? 2)
  )
  const taken = new Set<string>()
  if (due.length) {
    // Programa bağlı yoklama (scheduleId) ya da bağlanmadan alınmış sınıf yoklaması (sınıf + gün + başlangıç saati)
    const rows = await prisma.attendance.findMany({
      where: {
        date: { gte: new Date(keyToDate(from).getTime() - 12 * 3600_000), lte: new Date(keyToDate(to).getTime() + 36 * 3600_000) },
        OR: [
          { scheduleId: { in: [...new Set(due.map((l) => l.scheduleId))] } },
          { scheduleId: null, kind: "CLASS", classId: { in: [...new Set(due.map((l) => l.classId))] } },
        ],
      },
      select: { scheduleId: true, classId: true, startTime: true, date: true },
      distinct: ["scheduleId", "classId", "startTime", "date"],
    })
    for (const r of rows) {
      const day = dayKey(r.date)
      if (r.scheduleId) taken.add(`s:${r.scheduleId}:${day}`)
      if (r.classId) taken.add(`c:${r.classId}:${day}:${r.startTime}`)
    }
  }
  const isTaken = (l: { scheduleId: string; classId: string; day: string; startTime: string }) =>
    taken.has(`s:${l.scheduleId}:${l.day}`) || taken.has(`c:${l.classId}:${l.day}:${l.startTime}`)
  const missingAll = due.filter((l) => !isTaken(l))
  const escalateDays = cfg.escalateAfterDays ?? 1
  const criticalBefore = addDays(ctx.today, -escalateDays)
  // Listede son 14 gün; daha eski eksikler yalnızca uyum yüzdesine yansır
  const recentFrom = addDays(ctx.today, -14)
  const missing: DutyMissingItem[] = missingAll
    .filter((l) => l.day >= recentFrom)
    .sort((a, b) => (a.day === b.day ? a.startTime.localeCompare(b.startTime) : b.day.localeCompare(a.day)))
    .slice(0, MAX_MISSING)
    .map((l) => ({
      key: `att:${l.scheduleId}:${l.day}`,
      label: `${l.className} ${l.subjectName}`,
      detail: `${fmtDay(l.day)} ${l.startTime}–${l.endTime}`,
      day: l.day,
      severity: l.day <= criticalBefore ? "critical" : "remind",
      href: "/ogretmen/yoklama",
    }))
  const critical = missing.filter((m) => m.severity === "critical").length
  const done = due.length - missingAll.length
  return {
    rule: "attendance",
    label: DUTY_RULE_LABELS.attendance,
    expected: due.length,
    done,
    pct: compliancePct(done, due.length),
    status: due.length === 0 ? "none" : countStatus(missing.length, critical),
    window: windowLabel(ctx),
    summary:
      due.length === 0
        ? "Bu dönem yoklama beklenen ders yok"
        : `${due.length} dersin ${done}'inde yoklama alındı${missingAll.length ? `, ${missingAll.length} eksik` : ""}`,
    open: missingAll.length,
    missing,
  }
}

async function homeworkRule(ctx: DutyContext, staffId: string, slots: LessonSlot[]): Promise<DutyRuleResult> {
  const cfg = ctx.rules.homework.params
  const interval = cfg.intervalDays ?? 7
  const markWithin = cfg.markWithinDays ?? 3
  const classes = new Map<string, string>()
  for (const s of slots) classes.set(s.classId, s.className)
  const classIds = [...classes.keys()]

  const [homeworks, roster] = await Promise.all([
    prisma.homework.findMany({
      where: { teacherId: staffId, isActive: true, createdAt: { gte: keyToDate(ctx.year.startKey) } },
      select: {
        id: true,
        title: true,
        classId: true,
        dueDate: true,
        createdAt: true,
        assignments: { select: { studentId: true, isCompleted: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    activeStudentsOf(classIds),
  ])
  const classOfStudent = new Map(roster.map((r) => [r.student.id, r.classId]))

  const lastByClass = new Map<string, string>()
  for (const h of homeworks) {
    const day = dayKey(h.createdAt)
    const targets = new Set<string>()
    if (h.classId) targets.add(h.classId)
    for (const a of h.assignments) {
      const c = classOfStudent.get(a.studentId)
      if (c) targets.add(c)
    }
    for (const c of targets) if (!lastByClass.has(c) || lastByClass.get(c)! < day) lastByClass.set(c, day)
  }

  const missing: DutyMissingItem[] = []
  let done = 0
  // Dönemin ilk "aralık" günlerinde ödev beklenmez
  const termAge = daysSince(ctx.term.startKey, ctx.today) ?? 0
  const expectedClasses = termAge >= interval ? classIds : []
  for (const c of expectedClasses) {
    const last = lastByClass.get(c) ?? null
    const age = daysSince(last, ctx.today)
    if (age !== null && age <= interval) {
      done++
      continue
    }
    missing.push({
      key: `hw:${c}:${Math.floor((daysSince(ctx.term.startKey, ctx.today) ?? 0) / Math.max(1, interval))}`,
      label: classes.get(c) ?? "Sınıf",
      detail: last ? `Son ödev ${age} gün önce verildi` : "Bu yıl hiç ödev verilmedi",
      severity: age === null || age > interval * 2 ? "critical" : "remind",
      href: "/ogretmen/odevler",
    })
  }
  // Teslim tarihi geçtiği hâlde hiçbir öğrencinin teslimi işaretlenmemiş ödevler
  const markBefore = addDays(ctx.today, -markWithin)
  for (const h of homeworks) {
    if (dayKey(h.dueDate) > markBefore || dayKey(h.dueDate) < ctx.term.startKey) continue
    if (!h.assignments.length || h.assignments.some((a) => a.isCompleted)) continue
    missing.push({
      key: `hwmark:${h.id}`,
      label: `“${h.title}” teslimleri işaretlenmedi`,
      detail: `Teslim tarihi ${fmtDay(dayKey(h.dueDate))}`,
      severity: "remind",
      href: "/ogretmen/odevler",
    })
  }
  const critical = missing.filter((m) => m.severity === "critical").length
  return {
    rule: "homework",
    label: DUTY_RULE_LABELS.homework,
    expected: expectedClasses.length,
    done,
    pct: compliancePct(done, expectedClasses.length),
    status: expectedClasses.length === 0 && missing.length === 0 ? "none" : countStatus(missing.length, critical),
    window: `Son ${interval} gün`,
    summary: expectedClasses.length
      ? `${expectedClasses.length} sınıfın ${done}'ine son ${interval} günde ödev verildi`
      : "Ödev beklenen sınıf yok",
    open: missing.length,
    missing: missing.slice(0, MAX_MISSING),
  }
}

async function neredeyizRule(ctx: DutyContext, staffId: string): Promise<DutyRuleResult> {
  const lateCritical = ctx.rules.neredeyiz.params.lateDaysCritical ?? 5
  const subjects = await loadTeacherSubjects(staffId, ctx.year.id)
  const yc = ctx.yearContext ?? (await loadYearContexts([ctx.year.id])).get(ctx.year.id)
  let expected = 0
  let done = 0
  const missing: DutyMissingItem[] = []
  if (yc) {
    for (const s of subjects) {
      for (const { topic, ev } of evaluateSubjectTopics(s, { weeks: yc.weeks, cal: yc.cal, today: ctx.today })) {
        if (ev.state === "TAMAMLANDI" || ev.state === "GEC_TAMAMLANDI") {
          if (ev.plannedEndKey && ev.plannedEndKey <= ctx.today) {
            expected++
            done++
          }
        } else if (ev.state === "GECIKTI") {
          expected++
          missing.push({
            key: `ner:${topic.id}`,
            label: `${classLabel(s)} ${s.name}: ${topic.name}`,
            detail: `${ev.lateDays} ders günü gecikmede`,
            severity: ev.lateDays >= lateCritical ? "critical" : "remind",
            href: "/ogretmen/gecikmeler",
          })
        }
      }
    }
  }
  missing.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1))
  const critical = missing.filter((m) => m.severity === "critical").length
  return {
    rule: "neredeyiz",
    label: DUTY_RULE_LABELS.neredeyiz,
    expected,
    done,
    pct: compliancePct(done, expected),
    status: expected === 0 ? "none" : countStatus(missing.length, critical),
    window: "Bugüne kadar planlanan konular",
    summary: expected ? `Planlanan ${expected} konunun ${done}'i işaretlendi${missing.length ? `, ${missing.length} gecikmede` : ""}` : "Planlanmış konu yok",
    open: missing.length,
    missing: missing.slice(0, MAX_MISSING),
  }
}

/** Görüş / veli görüşmesi kapsaması: öğrencilerin kaçı bu dönem kayıt aldı */
async function coverageRule(
  ctx: DutyContext,
  rule: "comments" | "counselor_comments" | "parent_meetings",
  staffId: string,
  classIds: string[],
  classNames: Map<string, string>
): Promise<DutyRuleResult> {
  const cfg = ctx.rules[rule].params
  const roster = await activeStudentsOf(classIds)
  const studentIds = [...new Set(roster.map((r) => r.student.id))]
  const from = keyToDate(ctx.term.startKey)
  let covered = new Set<string>()
  if (studentIds.length) {
    if (rule === "parent_meetings") {
      const rows = await prisma.parentMeeting.findMany({
        where: { studentId: { in: studentIds }, meetingDate: { gte: from } },
        select: { studentId: true },
        distinct: ["studentId"],
      })
      covered = new Set(rows.map((r) => r.studentId))
    } else {
      const rows = await prisma.studentComment.findMany({
        where: { studentId: { in: studentIds }, staffId, createdAt: { gte: from } },
        select: { studentId: true },
        distinct: ["studentId"],
      })
      covered = new Set(rows.map((r) => r.studentId))
    }
  }
  const progress = termProgressPct(ctx.term.startKey, ctx.term.endKey, ctx.today)
  const status = coverageStatus(covered.size, studentIds.length, progress, cfg.remindAtPct ?? 50, cfg.warnAtPct ?? 80)
  const stage = progress >= (cfg.warnAtPct ?? 80) ? "warn" : progress >= (cfg.remindAtPct ?? 50) ? "remind" : null
  const seen = new Set<string>()
  const missing: DutyMissingItem[] = []
  for (const r of roster) {
    if (covered.has(r.student.id) || seen.has(r.student.id)) continue
    seen.add(r.student.id)
    missing.push({
      key: `${rule}:${ctx.term.label}:${stage ?? "early"}:${r.student.id}`,
      label: `${r.student.firstName} ${r.student.lastName}`,
      detail: classNames.get(r.classId),
      severity: status === "critical" ? "critical" : "remind",
      href: rule === "parent_meetings" ? `/students/${r.student.id}?tab=meetings` : `/students/${r.student.id}?tab=comments`,
    })
  }
  const what = rule === "parent_meetings" ? "velisiyle görüşüldü" : "görüş girildi"
  return {
    rule,
    label: DUTY_RULE_LABELS[rule],
    expected: studentIds.length,
    done: covered.size,
    pct: compliancePct(covered.size, studentIds.length),
    status,
    window: `${windowLabel(ctx)} (dönemin %${progress}'i geçti)`,
    summary: studentIds.length ? `${studentIds.length} öğrencinin ${covered.size}'${covered.size === 1 ? "i" : "inde"} ${what}` : "Öğrenci yok",
    open: studentIds.length - covered.size,
    // Dönemin hatırlatma eşiğine gelinmediyse ya da kapsama ilerlemeye ayak uyduruyorsa bildirim gitmez
    quiet: stage === null || status === "ok",
    missing: missing.slice(0, MAX_MISSING),
  }
}

// ── Rehberlik kuralları ──────────────────────────────────────────────────────────────

async function examsRule(ctx: DutyContext, staffId: string, classIds: string[]): Promise<DutyRuleResult> {
  const within = ctx.rules.exams.params.publishWithinDays ?? 5
  const exams = await prisma.exam.findMany({
    where: {
      examDate: { gte: keyToDate(ctx.term.startKey), lt: keyToDate(ctx.today) },
      status: { not: "ARCHIVED" },
      OR: [{ createdById: staffId }, ...(classIds.length ? [{ classId: { in: classIds } }] : [])],
    },
    select: { id: true, name: true, examDate: true, status: true },
    orderBy: { examDate: "asc" },
  })
  const deadlineBefore = addDays(ctx.today, -within)
  const missing: DutyMissingItem[] = []
  let expected = 0
  let done = 0
  for (const e of exams) {
    const day = dayKey(e.examDate)
    if (e.status === "PUBLISHED") {
      expected++
      done++
      continue
    }
    if (day > deadlineBefore) continue // süresi dolmadı
    expected++
    const lateBy = daysSince(day, ctx.today)! - within
    missing.push({
      key: `exam:${e.id}`,
      label: e.name,
      detail: `${fmtDay(day)} yapıldı, ${lateBy} gündür yayın bekliyor (${examStatusTr(e.status)})`,
      severity: lateBy >= within ? "critical" : "remind",
      href: `/rehberlik/sinavlar/${e.id}`,
    })
  }
  const critical = missing.filter((m) => m.severity === "critical").length
  return {
    rule: "exams",
    label: DUTY_RULE_LABELS.exams,
    expected,
    done,
    pct: compliancePct(done, expected),
    status: expected === 0 ? "none" : countStatus(missing.length, critical),
    window: windowLabel(ctx),
    summary: expected ? `${expected} sınavın ${done}'i yayınlandı` : "Yayın süresi dolan sınav yok",
    open: missing.length,
    missing,
  }
}

function examStatusTr(s: string): string {
  return (
    { DRAFT: "taslak", CONFIGURED: "hazırlanıyor", READY_FOR_SCAN: "okutmaya açık", SCANNING: "okutuluyor", IN_REVIEW: "kontrolde" } as Record<string, string>
  )[s] ?? s
}

async function earlyWarningRule(ctx: DutyContext, staffId: string, classIds: string[], classNames: Map<string, string>): Promise<DutyRuleResult> {
  const cfg = ctx.rules.early_warning.params
  const threshold = cfg.riskThreshold ?? 50
  const followUp = cfg.followUpDays ?? 7
  const roster = await activeStudentsOf(classIds)
  const ids = [...new Set(roster.map((r) => r.student.id))]
  const risks = await loadRiskForStudents(ids, ctx.today)
  const flagged = roster.filter((r) => (risks.get(r.student.id)?.score ?? 0) >= threshold)
  const flaggedIds = [...new Set(flagged.map((r) => r.student.id))]
  const since = keyToDate(addDays(ctx.today, -followUp))
  const contacted = new Set<string>()
  if (flaggedIds.length) {
    const [comments, meetings] = await Promise.all([
      prisma.studentComment.findMany({
        where: { studentId: { in: flaggedIds }, staffId, createdAt: { gte: since } },
        select: { studentId: true },
      }),
      prisma.parentMeeting.findMany({
        where: { studentId: { in: flaggedIds }, meetingDate: { gte: since } },
        select: { studentId: true },
      }),
    ])
    for (const r of [...comments, ...meetings]) contacted.add(r.studentId)
  }
  const missing: DutyMissingItem[] = []
  const seen = new Set<string>()
  for (const r of flagged.sort((a, b) => (risks.get(b.student.id)?.score ?? 0) - (risks.get(a.student.id)?.score ?? 0))) {
    if (contacted.has(r.student.id) || seen.has(r.student.id)) continue
    seen.add(r.student.id)
    const risk = risks.get(r.student.id)!
    missing.push({
      key: `ew:${r.student.id}:${ctx.today.slice(0, 7)}`,
      label: `${r.student.firstName} ${r.student.lastName} (risk ${risk.score})`,
      detail: [classNames.get(r.classId), risk.reasons[0]?.text].filter(Boolean).join(" · "),
      severity: risk.score >= 75 ? "critical" : "remind",
      href: `/students/${r.student.id}`,
    })
  }
  const done = flaggedIds.length - missing.length
  const critical = missing.filter((m) => m.severity === "critical").length
  return {
    rule: "early_warning",
    label: DUTY_RULE_LABELS.early_warning,
    expected: flaggedIds.length,
    done,
    pct: compliancePct(done, flaggedIds.length),
    status: flaggedIds.length === 0 ? "none" : countStatus(missing.length, critical),
    window: `Son ${followUp} gün`,
    summary: flaggedIds.length
      ? `Riskli ${flaggedIds.length} öğrencinin ${done}'iyle son ${followUp} günde görüşüldü`
      : "Riskli öğrenci yok",
    open: missing.length,
    missing: missing.slice(0, MAX_MISSING),
  }
}

// ── Personel raporu ──────────────────────────────────────────────────────────────────

export async function computeStaffDuties(staffId: string, ctx: DutyContext): Promise<StaffDutyReport | null> {
  const staff = await prisma.staff.findUnique({
    where: { id: staffId },
    select: { id: true, firstName: true, lastName: true, department: true, isActive: true },
  })
  if (!staff || !staff.isActive) return null

  const [schedules, counselorClasses] = await Promise.all([
    prisma.schedule.findMany({
      where: { teacherId: staffId, isActive: true, class: { academicYearId: ctx.year.id } },
      select: {
        id: true,
        classId: true,
        subjectName: true,
        subjectId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        class: { select: { name: true, saturdayEnabled: true, _count: { select: { students: true } } } },
      },
    }),
    prisma.class.findMany({ where: { counselorId: staffId, academicYearId: ctx.year.id }, select: { id: true, name: true } }),
  ])
  const slots: LessonSlot[] = schedules
    .filter((s) => s.class._count.students > 0)
    .map((s) => ({
      scheduleId: s.id,
      classId: s.classId,
      className: s.class.name,
      subjectName: s.subjectName,
      subjectId: s.subjectId,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      saturdayEnabled: s.class.saturdayEnabled,
    }))

  const isCounselorDept = staff.department === "REHBERLIK" || staff.department === "BAS_REHBERLIK"
  const roles = { teacher: slots.length > 0, counselor: isCounselorDept || counselorClasses.length > 0 }
  const r = ctx.rules
  const tasks: Array<Promise<DutyRuleResult>> = []

  if (roles.teacher) {
    const taught = new Map<string, string>()
    for (const s of slots) taught.set(s.classId, s.className)
    if (r.attendance.enabled) tasks.push(attendanceRule(ctx, staffId, slots))
    if (r.homework.enabled) tasks.push(homeworkRule(ctx, staffId, slots))
    if (r.neredeyiz.enabled) tasks.push(neredeyizRule(ctx, staffId))
    if (r.comments.enabled) tasks.push(coverageRule(ctx, "comments", staffId, [...taught.keys()], taught))
  }
  if (roles.counselor) {
    const ids = counselorClasses.map((c) => c.id)
    const names = new Map(counselorClasses.map((c) => [c.id, c.name]))
    if (r.parent_meetings.enabled) tasks.push(coverageRule(ctx, "parent_meetings", staffId, ids, names))
    if (r.early_warning.enabled) tasks.push(earlyWarningRule(ctx, staffId, ids, names))
    if (r.exams.enabled) tasks.push(examsRule(ctx, staffId, ids))
    if (r.counselor_comments.enabled) tasks.push(coverageRule(ctx, "counselor_comments", staffId, ids, names))
  }

  const results = await Promise.all(tasks)
  return {
    staff: { id: staff.id, firstName: staff.firstName, lastName: staff.lastName, department: staff.department },
    roles,
    results,
  }
}

/** Takip edilen personel: ders programında dersi olanlar ve rehberlik */
export async function trackedStaffIds(ctx: DutyContext): Promise<string[]> {
  const [teachers, counselors] = await Promise.all([
    prisma.schedule.findMany({
      where: { isActive: true, class: { academicYearId: ctx.year.id }, teacher: { isActive: true } },
      select: { teacherId: true },
      distinct: ["teacherId"],
    }),
    prisma.staff.findMany({
      where: {
        isActive: true,
        OR: [{ department: { in: ["REHBERLIK", "BAS_REHBERLIK"] } }, { assignedClasses: { some: { academicYearId: ctx.year.id } } }],
      },
      select: { id: true },
    }),
  ])
  return [...new Set([...teachers.map((t) => t.teacherId), ...counselors.map((c) => c.id)])]
}

/** Günlük uyum kaydını yazar (aynı gün tekrar çalışırsa günceller). */
export async function writeSnapshots(report: StaffDutyReport, day: string) {
  for (const res of report.results) {
    const data = {
      expected: res.expected,
      done: res.done,
      status: res.status,
      missing: res.missing.slice(0, MAX_MISSING) as unknown as Prisma.InputJsonValue,
    }
    await prisma.dutySnapshot.upsert({
      where: { staffId_rule_day: { staffId: report.staff.id, rule: res.rule, day } },
      create: { staffId: report.staff.id, rule: res.rule, day, ...data },
      update: data,
    })
  }
}

// ── Pano yardımcıları ───────────────────────────────────────────────────────────────

/** Öğretmenin ders programı (pano ve yoklama takvimi için) */
export async function loadTeacherSlots(ctx: DutyContext, staffId: string): Promise<LessonSlot[]> {
  const schedules = await prisma.schedule.findMany({
    where: { teacherId: staffId, isActive: true, class: { academicYearId: ctx.year.id } },
    select: {
      id: true,
      classId: true,
      subjectName: true,
      subjectId: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      class: { select: { name: true, saturdayEnabled: true, _count: { select: { students: true } } } },
    },
  })
  return schedules
    .filter((s) => s.class._count.students > 0)
    .map((s) => ({
      scheduleId: s.id,
      classId: s.classId,
      className: s.class.name,
      subjectName: s.subjectName,
      subjectId: s.subjectId,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      saturdayEnabled: s.class.saturdayEnabled,
    }))
}

export type AttendanceDay = { day: string; expected: number; done: number; leave: boolean; noSchool: boolean }

/** Gün gün yoklama durumu (ısı haritası): dönemin gerçek başından bugüne */
export async function attendanceCalendar(ctx: DutyContext, staffId: string, slots: LessonSlot[], fromKey?: string): Promise<AttendanceDay[]> {
  const from = fromKey ?? ctx.termStartRaw
  const to = windowEnd(ctx)
  if (to < from) return []
  const leaves = await leaveDaysOf(staffId, from, to)
  const expected = expectedLessons(ctx.cal, slots, from, to, staffId, new Set()).filter((l) =>
    lessonDue(l, ctx.today, ctx.nowTime, ctx.rules.attendance.params.graceHours ?? 2)
  )
  const rows = expected.length
    ? await prisma.attendance.findMany({
        where: {
          date: { gte: new Date(keyToDate(from).getTime() - 12 * 3600_000), lte: new Date(keyToDate(to).getTime() + 36 * 3600_000) },
          OR: [
            { scheduleId: { in: [...new Set(slots.map((l) => l.scheduleId))] } },
            { scheduleId: null, kind: "CLASS", classId: { in: [...new Set(slots.map((l) => l.classId))] } },
          ],
        },
        select: { scheduleId: true, classId: true, startTime: true, date: true },
        distinct: ["scheduleId", "classId", "startTime", "date"],
      })
    : []
  const taken = new Set<string>()
  for (const r of rows) {
    const day = dayKey(r.date)
    if (r.scheduleId) taken.add(`s:${r.scheduleId}:${day}`)
    if (r.classId) taken.add(`c:${r.classId}:${day}:${r.startTime}`)
  }
  const byDay = new Map<string, AttendanceDay>()
  for (let d = from; d <= to; d = addDays(d, 1)) {
    byDay.set(d, { day: d, expected: 0, done: 0, leave: leaves.has(d), noSchool: true })
  }
  for (const l of expected) {
    const e = byDay.get(l.day)!
    e.noSchool = false
    if (e.leave) continue
    e.expected++
    if (taken.has(`s:${l.scheduleId}:${l.day}`) || taken.has(`c:${l.classId}:${l.day}:${l.startTime}`)) e.done++
  }
  return [...byDay.values()]
}
