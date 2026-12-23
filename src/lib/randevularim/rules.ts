import { parseAppointmentTime, type AppointmentDto, type AppointmentHost, type AppointmentStatus } from "@/lib/renewal-appointments/rules"

/** "Randevularım" modülü: istemci ve sunucunun ortak kuralları (Prisma'sız). */

export const RANDEVU_MODULE = "randevularim"

export const OWN_CATEGORIES = ["ADAY", "TEKLIF", "VELI"] as const
export type OwnCategory = (typeof OWN_CATEGORIES)[number]
/** KAYIT: kayıt yenileme randevuları kendi tablosunda durur (lib/renewal-appointments) */
export const RANDEVU_CATEGORIES = [...OWN_CATEGORIES, "KAYIT"] as const
export type RandevuCategory = (typeof RANDEVU_CATEGORIES)[number]

export const RANDEVU_CATEGORY_LABELS: Record<RandevuCategory, string> = {
  ADAY: "Aday Öğrenci",
  TEKLIF: "Teklif Görüşmesi",
  VELI: "Veli Görüşmesi",
  KAYIT: "Kayıt Yenileme",
}

export type RandevuDto = {
  id: string
  category: RandevuCategory
  hostId: string
  hostName: string
  studentName: string
  grade: string | null
  parentName: string
  parentPhone: string | null
  appointmentAt: string
  note: string | null
  status: AppointmentStatus
  createdByName: string | null
  /** Yalnızca KAYIT: düzenleme penceresi ve "Yenilemeye Geç" için */
  renewal: AppointmentDto | null
}

export type RandevularResponse = {
  meId: string
  /** Başkaları adına randevu oluşturabilir ve herkesin randevusunu görür (öğrenci işleri, sistem yöneticisi) */
  canAssign: boolean
  /** Adına randevu oluşturulabilecek kişiler; randevu sahibinde yalnızca kendisi */
  hosts: AppointmentHost[]
  appointments: RandevuDto[]
}

/** Kayıtlı aday, teklif ya da öğrenciden formu dolduran öneri */
export type KisiOnerisi = { id: string; studentName: string; grade: string; parents: { name: string; phone: string }[] }

export type RandevuFields = {
  studentName: string
  grade: string | null
  parentName: string
  parentPhone: string | null
  appointmentAt: Date
  note: string | null
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")

export const ownCategory = (v: unknown): OwnCategory | undefined => OWN_CATEGORIES.find((c) => c === v)

export function validateRandevu(input: unknown): { ok: true; data: RandevuFields } | { ok: false; error: string } {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const studentName = text(o.studentName, 120)
  if (!studentName) return { ok: false, error: "Öğrenci adı zorunlu" }
  const parentName = text(o.parentName, 120)
  if (!parentName) return { ok: false, error: "Veli adı zorunlu" }
  const appointmentAt = parseAppointmentTime(o.date, o.time)
  if (!appointmentAt) return { ok: false, error: "Geçerli bir tarih ve saat girin" }
  return {
    ok: true,
    data: {
      studentName,
      grade: text(o.grade, 40) || null,
      parentName,
      parentPhone: text(o.parentPhone, 30) || null,
      appointmentAt,
      note: text(o.note, 1000) || null,
    },
  }
}
