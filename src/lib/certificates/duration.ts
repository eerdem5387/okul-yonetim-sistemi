import {
  getSubtypeConfig,
  resolveSubtypeMufredat,
  type ActivityMainType,
  type MufredatHafta,
} from "@/lib/activity-types-config"

/** Müfredattaki en büyük hafta numarası ("18–19" gibi aralıklar dahil) */
export function curriculumWeekCount(mufredat: MufredatHafta[] | undefined | null): number | null {
  let max = 0
  for (const row of mufredat ?? []) {
    for (const n of String(row.hafta).match(/\d+/g) ?? []) max = Math.max(max, Number(n))
  }
  return max > 0 ? max : null
}

export interface DurationSource {
  mainType: string
  subtype: string | null | undefined
  startDate: string | Date
  endDate: string | Date
  durationHours?: number | string | null
  durationDays?: number | string | null
  durationMonths?: number | string | null
  durationYears?: number | string | null
}

export interface ProgrammeDuration {
  value: string
  unit: string
  /** "40 weeks", "3 days", "1 year 2 months" */
  text: string
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`

/**
 * Sertifikadaki "Programme Duration" — sabit "40 weeks" yerine faaliyete göre:
 * 1) türün (faaliyet tarihindeki) müfredatının hafta sayısı,
 * 2) faaliyette girilen süre (yıl / ay / gün / saat),
 * 3) başlangıç–bitiş tarihleri.
 */
export function describeProgrammeDuration(src: DurationSource): ProgrammeDuration {
  const cfg = getSubtypeConfig(src.mainType as ActivityMainType, src.subtype ?? "")
  const weeks = curriculumWeekCount(resolveSubtypeMufredat(cfg, src.startDate)?.mufredat)
  if (weeks) return { value: String(weeks), unit: weeks === 1 ? "week" : "weeks", text: plural(weeks, "week") }

  const num = (v: unknown) => {
    const n = typeof v === "number" ? v : parseInt(String(v ?? ""), 10)
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  const all: [number, string][] = [
    [num(src.durationYears), "year"],
    [num(src.durationMonths), "month"],
    [num(src.durationDays), "day"],
    [num(src.durationHours), "hour"],
  ]
  const parts = all.filter(([n]) => n > 0)
  if (parts.length === 1) {
    const [n, u] = parts[0]
    return { value: String(n), unit: n === 1 ? u : `${u}s`, text: plural(n, u) }
  }
  if (parts.length > 1) {
    const text = parts.map(([n, u]) => plural(n, u)).join(" ")
    return { value: text, unit: "", text }
  }

  const start = new Date(src.startDate)
  const end = new Date(src.endDate)
  const days = Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())
    ? 1
    : Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1)
  if (days < 14) return { value: String(days), unit: days === 1 ? "day" : "days", text: plural(days, "day") }
  const w = Math.round(days / 7)
  return { value: String(w), unit: "weeks", text: plural(w, "week") }
}
