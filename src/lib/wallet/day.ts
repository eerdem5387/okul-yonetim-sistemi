import { isoDateTR } from "@/lib/dates"

/**
 * Günlük limitlerin günü Türkiye saatine göre 00:00'da başlar.
 * Türkiye 2016'dan beri yaz/kış saati uygulamıyor (sürekli UTC+3); gün başı bu yüzden sabit +03:00'tır.
 */
export type DayRange = { key: string; start: Date; end: Date }

export function istanbulDay(at: Date = new Date()): DayRange {
  const key = isoDateTR(at)
  const start = new Date(`${key}T00:00:00+03:00`)
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  return { key, start, end }
}
