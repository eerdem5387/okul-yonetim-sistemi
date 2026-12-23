import { isoDateTR } from "@/lib/dates"
import { parseAppointmentTime, type AppointmentDto, type AppointmentHost, type AppointmentResult, type AppointmentStatus } from "@/lib/renewal-appointments/rules"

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

export type RandevuDto = AppointmentResult & {
  id: string
  category: RandevuCategory
  /** Görüşecek kişi seçilmemiş kayıt yenileme randevusunda boş; yalnızca başkaları adına randevu verebilenler görür */
  hostId: string
  hostName: string
  /** VELI: listeden seçilen öğrenci; sonuç Veli Görüşmeleri'ne de işlenir */
  studentId: string | null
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
  studentId: string | null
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
      studentId: text(o.studentId, 40) || null,
      studentName,
      grade: text(o.grade, 40) || null,
      parentName,
      parentPhone: text(o.parentPhone, 30) || null,
      appointmentAt,
      note: text(o.note, 1000) || null,
    },
  }
}

/** Ekrandaki dört görünüm */
export const GORUNUMLER = ["bugun", "yaklasan", "bekleyen", "gecmis"] as const
export type Gorunum = (typeof GORUNUMLER)[number]
export const GORUNUM_LABELS: Record<Gorunum, string> = {
  bugun: "Bugün",
  yaklasan: "Yaklaşan",
  bekleyen: "Sonuç bekleyen",
  gecmis: "Geçmiş",
}

type Zamanli = { status: AppointmentStatus; appointmentAt: string; renewal?: { renewed: boolean } | null }

/** Kaydı yenilenen öğrencinin planlı randevusunda yapılacak iş kalmaz */
const acik = (a: Zamanli) => a.status === "PLANLANDI" && !a.renewal?.renewed

/** Saati geçmiş ama sonucu girilmemiş */
export const sonucBekliyor = (a: Zamanli, now: number): boolean => acik(a) && new Date(a.appointmentAt).getTime() <= now

export function gorunumde(a: Zamanli, gorunum: Gorunum, now: number): boolean {
  if (gorunum === "bugun") return a.status !== "IPTAL" && isoDateTR(a.appointmentAt) === isoDateTR(now)
  if (gorunum === "yaklasan") return acik(a) && new Date(a.appointmentAt).getTime() > now
  return gorunum === "bekleyen" ? sonucBekliyor(a, now) : !acik(a)
}

/** Geri sayım: "2 gün 4 sa", bir günden azsa "01:20:35" */
export function geriSayim(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const gun = Math.floor(s / 86400)
  const sa = Math.floor((s % 86400) / 3600)
  if (gun) return `${gun} gün ${sa} sa`
  return [sa, Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":")
}

/** "25 dk", "3 sa 10 dk", "2 gün" */
export function sureMetni(ms: number): string {
  const dk = Math.max(1, Math.round(Math.abs(ms) / 60000))
  if (dk < 60) return `${dk} dk`
  if (dk < 1440) return [`${Math.floor(dk / 60)} sa`, dk % 60 && `${dk % 60} dk`].filter(Boolean).join(" ")
  return `${Math.floor(dk / 1440)} gün`
}
