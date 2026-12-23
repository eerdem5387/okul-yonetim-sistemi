import { isoDateTR } from "@/lib/dates"

/** Kayıt yenileme randevuları: istemci ve sunucunun ortak kuralları (Prisma'sız). */

export const APPOINTMENT_STATUSES = ["PLANLANDI", "GELDI", "GELMEDI", "IPTAL"] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  PLANLANDI: "Planlandı",
  GELDI: "Geldi",
  GELMEDI: "Gelmedi",
  IPTAL: "İptal",
}

export const PARENT_RELATIONS = ["ANNE", "BABA", "DIGER"] as const
export type AppointmentParentRelation = (typeof PARENT_RELATIONS)[number]
export const PARENT_RELATION_LABELS: Record<AppointmentParentRelation, string> = {
  ANNE: "Anne",
  BABA: "Baba",
  DIGER: "Diğer",
}

/** Adına randevu verilebilecek kişi ("Randevularım" modülünün yetkilisi) */
export type AppointmentHost = { id: string; name: string; department: string }

/** Görüşmenin sonucu ve varsa önceki / devam görüşmesi (kayıt yenileme ve Randevularım ortak) */
export type AppointmentResult = {
  /** GELDI: görüşme sonucu, GELMEDI: gelmeme nedeni, IPTAL: iptal nedeni */
  resultNote: string | null
  resultByName: string | null
  /** Bu randevu bir görüşmenin devamıysa o görüşme */
  previous: { appointmentAt: string; status: AppointmentStatus; resultNote: string | null } | null
  /** Bu görüşmeden sonra verilen yeni randevunun zamanı */
  nextAt: string | null
}

export type AppointmentDto = AppointmentResult & {
  id: string
  studentId: string
  studentName: string
  grade: string
  parentRelation: AppointmentParentRelation
  parentName: string
  parentPhone: string | null
  appointmentAt: string
  meetWith: string | null
  hostId: string | null
  note: string | null
  status: AppointmentStatus
  createdByName: string | null
  mine: boolean
  renewed: boolean
}

/** Kaydını yenilememiş ve açık randevusu olmayan öğrenci */
export type WaitingStudentDto = {
  id: string
  firstName: string
  lastName: string
  tcNumber: string
  grade: string
  motherName: string
  motherPhone: string
  fatherName: string
  fatherPhone: string
  last: { status: AppointmentStatus; appointmentAt: string } | null
}

export type AppointmentsResponse = {
  period: string | null
  appointments: AppointmentDto[]
  waiting: WaitingStudentDto[]
  hosts: AppointmentHost[]
}

export type AppointmentFields = {
  parentRelation: AppointmentParentRelation
  parentName: string
  parentPhone: string | null
  appointmentAt: Date
  meetWith: string | null
  note: string | null
}

/** "2027-01-12" + "14:30" (Türkiye saati, yıl boyu UTC+3) → an; geçersizse null */
export function parseAppointmentTime(date: unknown, time: unknown): Date | null {
  if (typeof date !== "string" || typeof time !== "string") return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const at = new Date(`${date}T${time}:00+03:00`)
  // 31 Şubat gibi taşan tarihler reddedilir
  return !Number.isNaN(at.getTime()) && isoDateTR(at) === date ? at : null
}

const TR_TIME = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
export const timeTR = (value: string | Date): string => TR_TIME.format(new Date(value))

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")

export function validateAppointment(input: unknown): { ok: true; data: AppointmentFields } | { ok: false; error: string } {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const relation = PARENT_RELATIONS.find((r) => r === o.parentRelation)
  if (!relation) return { ok: false, error: "Veli seçin" }
  const parentName = text(o.parentName, 120)
  if (!parentName) return { ok: false, error: "Veli adı zorunlu" }
  const appointmentAt = parseAppointmentTime(o.date, o.time)
  if (!appointmentAt) return { ok: false, error: "Geçerli bir tarih ve saat girin" }
  return {
    ok: true,
    data: {
      parentRelation: relation,
      parentName,
      parentPhone: text(o.parentPhone, 30) || null,
      appointmentAt,
      meetWith: text(o.meetWith, 120) || null,
      note: text(o.note, 1000) || null,
    },
  }
}

export const isPastDay = (at: Date, now: Date = new Date()): boolean => isoDateTR(at) < isoDateTR(now)

/** Planlanan randevuya sonuç girilir; yanlış girilen sonuç yeniden "Planlandı" yapılabilir. */
export function canChangeStatus(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return from === "PLANLANDI" ? to !== "PLANLANDI" : to === "PLANLANDI"
}

/** Yalnızca planlanan randevu düzenlenir, gelinmeyen randevu ertelenir. */
export const canEditAppointment = (status: AppointmentStatus): boolean => status === "PLANLANDI" || status === "GELMEDI"

/** Verilen günün haftası (Pazartesi–Pazar), "YYYY-AA-GG" olarak */
export function weekRange(day: string): { from: string; to: string } {
  const d = new Date(`${day}T00:00:00Z`)
  const monday = d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  return { from: iso(monday), to: iso(monday + 6 * 86_400_000) }
}

/** Tek dokunuşla seçilen gelmeme nedenleri; serbest metin de yazılabilir */
export const NO_SHOW_REASONS = ["Haber vermeden gelmedi", "Telefonla ulaşılamadı", "Hastalık ya da acil durum", "İş yoğunluğu", "Randevuyu unuttu", "Görüşmekten vazgeçti"] as const

export const RESULT_NOTE_MAX = 2000

export type ResultFields = {
  status: Exclude<AppointmentStatus, "PLANLANDI">
  resultNote: string | null
  /** Aynı kişiyle ileri tarihli yeni randevu */
  followUpAt: Date | null
}

/**
 * Sonuç girişi: Geldi'de görüşme notu, Gelmedi'de neden zorunlu; ikisinde de yeni randevu verilebilir.
 * `resultNote` göndermeyen eski mobil sürümler yalnızca durumu değiştirebilir.
 */
export function validateResult(input: unknown, now: Date = new Date()): { ok: true; data: ResultFields } | { ok: false; error: string } {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const status = APPOINTMENT_STATUSES.find((s) => s === o.status)
  if (!status || status === "PLANLANDI") return { ok: false, error: "Geçersiz durum" }
  const resultNote = text(o.resultNote, RESULT_NOTE_MAX) || null
  if (o.resultNote !== undefined && !resultNote && status !== "IPTAL")
    return { ok: false, error: status === "GELDI" ? "Görüşme sonucunu yazın" : "Gelmeme nedenini yazın" }
  let followUpAt: Date | null = null
  if (o.followUp != null) {
    if (status === "IPTAL") return { ok: false, error: "İptal edilen randevuya devam görüşmesi eklenemez" }
    const f = (typeof o.followUp === "object" ? o.followUp : {}) as Record<string, unknown>
    followUpAt = parseAppointmentTime(f.date, f.time)
    if (!followUpAt) return { ok: false, error: "Yeni görüşme için geçerli bir tarih ve saat girin" }
    if (followUpAt.getTime() <= now.getTime()) return { ok: false, error: "Yeni görüşme ileri bir tarih ve saatte olmalı" }
  }
  return { ok: true, data: { status, resultNote, followUpAt } }
}

/** Sonuç planlı randevuya girilir; girilmiş sonucun notu sonradan tamamlanabilir ya da düzeltilebilir. */
export const canSetResult = (from: AppointmentStatus, to: AppointmentStatus): boolean => from === "PLANLANDI" || from === to

type ChainRow = { id: string; previousId: string | null; status: AppointmentStatus; appointmentAt: Date; resultNote: string | null; resultByName: string | null }

/** Randevuları önceki ve devam görüşmelerine bağlar. */
export function resultLinker(rows: readonly ChainRow[]): (r: ChainRow) => AppointmentResult {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const next = new Map(rows.filter((r) => r.previousId && r.status !== "IPTAL").map((r) => [r.previousId!, r]))
  return (r) => {
    const prev = r.previousId ? byId.get(r.previousId) : undefined
    return {
      resultNote: r.resultNote,
      resultByName: r.resultByName,
      previous: prev ? { appointmentAt: prev.appointmentAt.toISOString(), status: prev.status, resultNote: prev.resultNote } : null,
      nextAt: next.get(r.id)?.appointmentAt.toISOString() ?? null,
    }
  }
}
