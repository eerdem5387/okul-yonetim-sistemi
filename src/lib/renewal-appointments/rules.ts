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

export type AppointmentDto = {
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
