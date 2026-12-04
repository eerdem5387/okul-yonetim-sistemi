/**
 * Yeni faaliyet formunun akıllı varsayılanları — web formu ve mobil uygulama (type-catalog API) ortak kullanır.
 * Öğretmen tüm alanları değiştirebilir; burada yalnızca başlangıç değerleri üretilir.
 */
import {
  GUNCEL_MUFREDAT_YILI,
  resolveSubtypeMufredat,
  type SubtypeConfig,
} from "@/lib/activity-types-config"

export const SCHOOL_NAME = "Levent College"

export interface NewActivityDefaults {
  organizerName?: string
  location?: string
  title?: string
  description?: string
  durationMonths?: string
  /** YYYY-MM-DD */
  startDate?: string
  /** YYYY-MM-DD */
  endDate?: string
}

const dateOnly = (iso: string) => iso.split("T")[0] ?? ""

/** Yıllık programın açıklaması: müfredattaki ilk konulardan kısa bir özet. */
export function describeProgramme(cfg: SubtypeConfig): string {
  const m = resolveSubtypeMufredat(cfg)
  const topics = [
    ...new Set(
      (m?.mufredat ?? [])
        .filter((r) => r.icerik.trim() && !/break|holiday|tatil/i.test(r.konu))
        .map((r) => r.konu.trim())
    ),
  ].slice(0, 5)
  const year = (m?.akademikYil ?? GUNCEL_MUFREDAT_YILI).replace("-", "–")
  const base = `${cfg.programmeName} annual programme of the ${year} academic year (40 weeks).`
  return topics.length > 0 ? `${base} Topics include: ${topics.join("; ")} and more.` : base
}

/**
 * Tür ve aktif akademik yıl aralığına göre varsayılanlar.
 * activeRange: aktif akademik yılın başlangıç/bitişi (ISO); yalnızca türün o yıla ait müfredatı varsa tarih olarak kullanılır.
 */
export function newActivityDefaults(
  mainType: string,
  cfg: SubtypeConfig | undefined,
  activeRange?: { startDate: string; endDate: string } | null
): NewActivityDefaults {
  const d: NewActivityDefaults = {}
  if (mainType !== "TURNUVA") d.organizerName = SCHOOL_NAME
  if (mainType !== "GEZI" && mainType !== "TURNUVA") d.location = SCHOOL_NAME
  if (cfg?.programmeName) {
    d.title = `${cfg.programmeName} Annual Programme ${GUNCEL_MUFREDAT_YILI.replace("-", "–")}`
    d.description = describeProgramme(cfg)
    d.durationMonths = "9"
  }
  if (cfg && activeRange && resolveSubtypeMufredat(cfg, activeRange.startDate)?.akademikYil === GUNCEL_MUFREDAT_YILI) {
    d.startDate = dateOnly(activeRange.startDate)
    d.endDate = dateOnly(activeRange.endDate)
  }
  return d
}
