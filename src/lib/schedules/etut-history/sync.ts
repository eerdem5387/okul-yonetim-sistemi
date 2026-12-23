/**
 * Geçmiş etüt kayıtları (EtutHistory).
 *
 * ÖÇG, kulüp ve deneme programları yerinde değiştirilir (öğrenci, öğretmen, konu her hafta değişebilir);
 * geçmiş haftada öğrencinin hangi etütte ne işlediği bu yüzden programdan okunamaz.
 * Burada her etüt saati bittiği anda o saate kayıtlı öğrencilere programın anlık görüntüsü yazılır.
 *
 * Nasıl doğru kalır: `etut_history_sync.syncedUntil` ("işaret") son işlenen anı tutar. Senkron,
 * işaret ile şimdi arasında biten etüt saatlerini programın ŞU ANKİ hâliyle yazar. Program her
 * değişmeden önce senkron çalıştırıldığı için (bkz. extension.ts) bu aralıkta program değişmemiştir;
 * yani yazılan, o saatte gerçekten geçerli olan programdır. Okuma ekranları da açılırken senkron
 * çalıştırır; böylece biten etüt hemen görünür.
 *
 * Bu dosya `@/lib/prisma`'yı içe aktarmaz (prisma.ts uzantısı bunu kullanır); istemci parametre gelir.
 */
import type { EtutHistoryKind, PrismaClient } from "@prisma/client"
import { isoDateTR } from "@/lib/dates"
import { parseStudentGradeLevel } from "@/lib/student-grade-level"

const SYNC_ID = "global"
/** Uzun süre kimse açmazsa geriye en fazla bu kadar gün işlenir. */
const MAX_BACKFILL_DAYS = 45
const DAY_MS = 24 * 60 * 60 * 1000

type Client = Pick<
  PrismaClient,
  | "etutHistory"
  | "etutHistorySync"
  | "studyGroupSession"
  | "studyGroupStudent"
  | "clubScheduleExclusion"
  | "clubSchedule"
  | "clubSelection"
  | "clubGroupStudent"
  | "gradeEtutExam"
  | "student"
  | "holiday"
  | "academicYear"
>

/** "09:00" / "9:00:00" → "09:00" */
function hhmm(t: string): string {
  const m = String(t ?? "").trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return "00:00"
  return `${m[1].padStart(2, "0")}:${m[2]}`
}

/** Türkiye (UTC+3, yaz saati yok) gün + saat → an */
export function trInstant(isoDate: string, time: string): Date {
  return new Date(`${isoDate}T${hhmm(time)}:00+03:00`)
}

/** "YYYY-AA-GG" → 1 (Pazartesi) … 7 (Pazar) */
export function isoDayOfWeek(isoDate: string): number {
  const d = new Date(`${isoDate}T12:00:00+03:00`).getUTCDay()
  return d === 0 ? 7 : d
}

function addDays(isoDate: string, n: number): string {
  return isoDateTR(new Date(new Date(`${isoDate}T12:00:00+03:00`).getTime() + n * DAY_MS))
}

/** Postgres DATE sütunu için: gün başı UTC */
function dateColumn(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`)
}

type Slot = {
  kind: EtutHistoryKind
  sourceId: string
  dayOfWeek: number
  startTime: string
  endTime: string
  title: string
  subtitle: string | null
  topic: string | null
  /** ÖÇG konusunu programa giren personel */
  topicSetByName?: string | null
  teacherId: string | null
  teacherName: string | null
  room: string | null
  /** Öğrenci listesi ayrıca çözülür */
  ref:
    | { type: "study"; studyGroupId: string }
    | { type: "clubGroup"; clubGroupId: string }
    | { type: "clubSelection"; clubId: string }
    | { type: "exam"; grade: number }
}

function name(p: { firstName: string; lastName: string } | null | undefined): string | null {
  return p ? `${p.firstName} ${p.lastName}`.trim() : null
}

async function loadSlots(db: Client): Promise<Slot[]> {
  const [sessions, clubSchedules, exams] = await Promise.all([
    db.studyGroupSession.findMany({
      where: { isActive: true, studyGroup: { isActive: true } },
      select: {
        id: true,
        studyGroupId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
        topic: true,
        topicSetByName: true,
        teacherId: true,
        teacher: { select: { firstName: true, lastName: true } },
        studyGroup: { select: { name: true } },
      },
    }),
    db.clubSchedule.findMany({
      where: { isActive: true },
      select: {
        id: true,
        clubId: true,
        clubGroupId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
        instructorId: true,
        instructor: { select: { firstName: true, lastName: true } },
        club: {
          select: {
            name: true,
            instructorId: true,
            instructor: { select: { firstName: true, lastName: true } },
          },
        },
        clubGroup: { select: { name: true } },
      },
    }),
    db.gradeEtutExam.findMany({
      where: { isActive: true },
      select: {
        id: true,
        grade: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        title: true,
        proctors: {
          select: { teacherId: true, room: true, teacher: { select: { firstName: true, lastName: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
  ])

  const slots: Slot[] = []
  for (const s of sessions) {
    slots.push({
      kind: "STUDY_GROUP",
      sourceId: s.id,
      dayOfWeek: s.dayOfWeek,
      startTime: hhmm(s.startTime),
      endTime: hhmm(s.endTime),
      title: s.studyGroup.name,
      subtitle: null,
      topic: s.topic?.trim() || null,
      topicSetByName: s.topicSetByName?.trim() || null,
      teacherId: s.teacherId,
      teacherName: name(s.teacher),
      room: s.room?.trim() || null,
      ref: { type: "study", studyGroupId: s.studyGroupId },
    })
  }
  for (const c of clubSchedules) {
    const teacher = c.instructor ?? c.club.instructor ?? null
    slots.push({
      kind: "CLUB",
      sourceId: c.id,
      dayOfWeek: c.dayOfWeek,
      startTime: hhmm(c.startTime),
      endTime: hhmm(c.endTime),
      title: c.club.name,
      // Grup adı kulüp adıyla aynıysa tekrar etme
      subtitle: c.clubGroup?.name && c.clubGroup.name !== c.club.name ? c.clubGroup.name : null,
      // Kulüp programının notu yönetim içindir; veliye gösterilmez
      topic: null,
      teacherId: c.instructorId ?? c.club.instructorId ?? null,
      teacherName: name(teacher),
      room: c.room?.trim() || null,
      ref: c.clubGroupId ? { type: "clubGroup", clubGroupId: c.clubGroupId } : { type: "clubSelection", clubId: c.clubId },
    })
  }
  for (const e of exams) {
    const rooms = e.proctors.map((p) => p.room?.trim()).filter(Boolean)
    slots.push({
      kind: "EXAM",
      sourceId: e.id,
      dayOfWeek: e.dayOfWeek,
      startTime: hhmm(e.startTime),
      endTime: hhmm(e.endTime),
      title: e.title || "Deneme Sınavı",
      subtitle: `${e.grade}. sınıf deneme`,
      topic: null,
      teacherId: e.proctors[0]?.teacherId ?? null,
      teacherName: e.proctors.map((p) => name(p.teacher)).filter(Boolean).join(", ") || null,
      room: rooms.length ? rooms.join(", ") : null,
      ref: { type: "exam", grade: e.grade },
    })
  }
  return slots
}

/** Gün okul günü mü: aktif öğretim yılı içinde ve konu işlenemeyen tatile denk gelmiyor. */
export async function loadDayFilter(db: Client, fromIso: string, toIso: string) {
  const [year, holidays] = await Promise.all([
    db.academicYear.findFirst({ where: { isActive: true }, select: { startDate: true, endDate: true } }),
    db.holiday.findMany({
      where: {
        blocksTeaching: true,
        startDate: { lte: new Date(`${toIso}T23:59:59+03:00`) },
        endDate: { gte: new Date(`${fromIso}T00:00:00+03:00`) },
      },
      select: { startDate: true, endDate: true },
    }),
  ])
  const yearStart = year?.startDate ? isoDateTR(year.startDate) : null
  const yearEnd = year?.endDate ? isoDateTR(year.endDate) : null
  const ranges = holidays.map((h) => [isoDateTR(h.startDate), isoDateTR(h.endDate)] as const)
  return (iso: string) => {
    if (yearStart && iso < yearStart) return false
    if (yearEnd && iso > yearEnd) return false
    return !ranges.some(([a, b]) => iso >= a && iso <= b)
  }
}

type Occurrence = { slot: Slot; isoDate: string }

async function resolveStudents(db: Client, occurrences: Occurrence[]) {
  const studyIds = new Set<string>()
  const clubGroupIds = new Set<string>()
  const clubIds = new Set<string>()
  const clubScheduleIds = new Set<string>()
  let needsGrades = false
  for (const { slot } of occurrences) {
    if (slot.ref.type === "study") studyIds.add(slot.ref.studyGroupId)
    else if (slot.ref.type === "clubGroup") clubGroupIds.add(slot.ref.clubGroupId)
    else if (slot.ref.type === "clubSelection") clubIds.add(slot.ref.clubId)
    else needsGrades = true
    if (slot.kind === "CLUB") clubScheduleIds.add(slot.sourceId)
  }
  // Ayrılmış ve yalnızca gelecek yıla ön kayıtlı öğrenciler etüde girmez
  const activeStudent = { leftAt: null, preEnrollment: false } as const

  const [studyMembers, clubGroupMembers, clubSelections, groupedClubMembers, exclusions, students] = await Promise.all([
    studyIds.size
      ? db.studyGroupStudent.findMany({
          where: { studyGroupId: { in: [...studyIds] }, student: activeStudent },
          select: { studyGroupId: true, studentId: true },
        })
      : Promise.resolve([] as { studyGroupId: string; studentId: string }[]),
    clubGroupIds.size
      ? db.clubGroupStudent.findMany({
          where: { clubGroupId: { in: [...clubGroupIds] }, student: activeStudent },
          select: { clubGroupId: true, studentId: true },
        })
      : Promise.resolve([] as { clubGroupId: string; studentId: string }[]),
    clubIds.size
      ? db.clubSelection.findMany({
          where: { clubId: { in: [...clubIds] }, student: activeStudent },
          select: { clubId: true, studentId: true },
        })
      : Promise.resolve([] as { clubId: string; studentId: string }[]),
    // Grupsuz kulüp programı: o kulübün bir grubunda olan öğrenci grubunun programına gider
    clubIds.size
      ? db.clubGroupStudent.findMany({
          where: { clubGroup: { clubId: { in: [...clubIds] } } },
          select: { studentId: true, clubGroup: { select: { clubId: true } } },
        })
      : Promise.resolve([] as { studentId: string; clubGroup: { clubId: string } }[]),
    clubScheduleIds.size
      ? db.clubScheduleExclusion.findMany({
          where: { clubScheduleId: { in: [...clubScheduleIds] } },
          select: { clubScheduleId: true, studentId: true },
        })
      : Promise.resolve([] as { clubScheduleId: string; studentId: string }[]),
    needsGrades
      ? db.student.findMany({ where: activeStudent, select: { id: true, grade: true } })
      : Promise.resolve([] as { id: string; grade: string }[]),
  ])

  const group = <T,>(rows: T[], key: (r: T) => string, val: (r: T) => string) => {
    const m = new Map<string, string[]>()
    for (const r of rows) {
      const k = key(r)
      const list = m.get(k)
      if (list) list.push(val(r))
      else m.set(k, [val(r)])
    }
    return m
  }
  const byStudy = group(studyMembers, (r) => r.studyGroupId, (r) => r.studentId)
  const byClubGroup = group(clubGroupMembers, (r) => r.clubGroupId, (r) => r.studentId)
  const bySelection = group(clubSelections, (r) => r.clubId, (r) => r.studentId)
  const groupedInClub = new Set(groupedClubMembers.map((r) => `${r.clubGroup.clubId}|${r.studentId}`))
  const excluded = new Set(exclusions.map((e) => `${e.clubScheduleId}|${e.studentId}`))
  const byGrade = new Map<number, string[]>()
  for (const s of students) {
    const g = parseStudentGradeLevel(s.grade)
    if (g == null) continue
    const list = byGrade.get(g)
    if (list) list.push(s.id)
    else byGrade.set(g, [s.id])
  }

  return (slot: Slot): string[] => {
    let ids: string[]
    const ref = slot.ref
    if (ref.type === "study") ids = byStudy.get(ref.studyGroupId) ?? []
    else if (ref.type === "clubGroup") ids = byClubGroup.get(ref.clubGroupId) ?? []
    else if (ref.type === "clubSelection")
      ids = (bySelection.get(ref.clubId) ?? []).filter((id) => !groupedInClub.has(`${ref.clubId}|${id}`))
    else ids = byGrade.get(ref.grade) ?? []
    if (slot.kind === "CLUB") ids = ids.filter((id) => !excluded.has(`${slot.sourceId}|${id}`))
    return [...new Set(ids)]
  }
}

/** Etüt saatlerini o saatin öğrencilerine açar (öğrenci başına bir satır). */
async function occurrenceRows(db: Client, occurrences: Occurrence[]) {
  const studentsOf = await resolveStudents(db, occurrences)
  return occurrences.flatMap(({ slot, isoDate }) =>
    studentsOf(slot).map((studentId) => ({
      studentId,
      date: dateColumn(isoDate),
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      kind: slot.kind,
      sourceId: slot.sourceId,
      title: slot.title,
      subtitle: slot.subtitle,
      topic: slot.topic,
      topicSetByName: slot.topicSetByName ?? null,
      teacherId: slot.teacherId,
      teacherName: slot.teacherName,
      room: slot.room,
    }))
  )
}

/** Etüt saatlerini o saatin öğrencilerine yazar; var olan kayıtlara dokunmaz (tekil anahtar). */
async function writeOccurrences(db: Client, occurrences: Occurrence[]): Promise<number> {
  let written = 0
  if (occurrences.length === 0) return 0
  const rows = await occurrenceRows(db, occurrences)
  for (let i = 0; i < rows.length; i += 1000) {
    const res = await db.etutHistory.createMany({ data: rows.slice(i, i + 1000), skipDuplicates: true })
    written += res.count
  }
  return written
}

/**
 * Şu an işlenmekte olan ÖÇG etütlerini, program değişmeden ÖNCE geçmişe yazar.
 * Böylece etüt sırasında konu (ya da öğretmen/derslik) değiştirilirse o etüt eski hâliyle kayda
 * geçer; değişiklik ancak gelecek haftanın etüdünde geçerli olur. Etüt bitince çalışan senkron
 * aynı kaydı tekil anahtar sayesinde yeniden yazmaz.
 * Değiştirilmek üzere olan atama id'leriyle, yazmadan hemen önce çağrılmalı.
 */
export async function snapshotRunningStudySessions(
  db: Client,
  sessionIds: string[],
  now: Date = new Date()
): Promise<number> {
  if (sessionIds.length === 0) return 0
  const today = isoDateTR(now)
  const isSchoolDay = await loadDayFilter(db, today, today)
  if (!isSchoolDay(today)) return 0
  const dow = isoDayOfWeek(today)
  const ids = new Set(sessionIds)
  const slots = (await loadSlots(db)).filter(
    (s) =>
      s.kind === "STUDY_GROUP" &&
      ids.has(s.sourceId) &&
      s.dayOfWeek === dow &&
      trInstant(today, s.startTime) <= now &&
      now < trInstant(today, s.endTime)
  )
  return writeOccurrences(
    db,
    slots.map((slot) => ({ slot, isoDate: today }))
  )
}

/**
 * Aralıkta henüz bitmemiş etütler, programın şu anki hâliyle öğrenci bazında (yazmaz, yalnızca okur).
 * `recorded`: geçmişe zaten yazılmış etütler ("sourceId|YYYY-AA-GG"), ör. konusu etüt sırasında değişenler.
 */
export async function plannedEtutRows(
  db: Client,
  fromIso: string,
  toIso: string,
  recorded: Set<string>,
  now: Date = new Date()
) {
  const today = isoDateTR(now)
  const start = fromIso > today ? fromIso : today
  if (toIso < start) return []
  const [slots, isSchoolDay] = await Promise.all([loadSlots(db), loadDayFilter(db, start, toIso)])
  const occurrences: Occurrence[] = []
  for (let day = start; day <= toIso; day = addDays(day, 1)) {
    if (!isSchoolDay(day)) continue
    const dow = isoDayOfWeek(day)
    for (const slot of slots) {
      if (slot.dayOfWeek !== dow || trInstant(day, slot.endTime) <= now) continue
      if (!recorded.has(`${slot.sourceId}|${day}`)) occurrences.push({ slot, isoDate: day })
    }
  }
  return occurrences.length ? occurrenceRows(db, occurrences) : []
}

export type EtutSyncResult = { from: Date; to: Date; slots: number; written: number }

/**
 * İşaretten `now`'a kadar biten tüm etüt saatlerini kaydeder ve işareti ilerletir.
 * Aynı anda iki kez çalışırsa tekil anahtar sayesinde kayıt çiftlenmez.
 */
export async function syncEtutHistory(db: Client, now: Date = new Date()): Promise<EtutSyncResult> {
  const state = await db.etutHistorySync.findUnique({ where: { id: SYNC_ID } })
  // İlk çalıştırma: bugünün başından itibaren (öncesinin programı bilinmiyor)
  let from = state?.syncedUntil ?? trInstant(isoDateTR(now), "00:00")
  const floor = new Date(now.getTime() - MAX_BACKFILL_DAYS * DAY_MS)
  if (from < floor) from = floor
  if (from >= now) return { from, to: now, slots: 0, written: 0 }

  const slots = await loadSlots(db)
  const fromIso = isoDateTR(from)
  const toIso = isoDateTR(now)
  const isSchoolDay = await loadDayFilter(db, fromIso, toIso)

  const occurrences: Occurrence[] = []
  for (let day = fromIso; day <= toIso; day = addDays(day, 1)) {
    if (!isSchoolDay(day)) continue
    const dow = isoDayOfWeek(day)
    for (const slot of slots) {
      if (slot.dayOfWeek !== dow) continue
      const end = trInstant(day, slot.endTime)
      if (end > from && end <= now) occurrences.push({ slot, isoDate: day })
    }
  }

  const written = await writeOccurrences(db, occurrences)

  await db.etutHistorySync.upsert({
    where: { id: SYNC_ID },
    create: { id: SYNC_ID, syncedUntil: now },
    update: { syncedUntil: now },
  })
  return { from, to: now, slots: occurrences.length, written }
}
