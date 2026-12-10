/**
 * Öğrenci Panosu grafik renkleri — dataviz yöntemiyle doğrulandı (validate_palette.js, açık zemin #ffffff).
 * - Öğrenci tek vurgu rengi (mavi); ortalama bağlam grisi + kesikli çizgi (renge ek ikinci kodlama).
 * - Doğru / yanlış: mavi / turuncu (yeşil-kırmızı çifti renk körlüğü testinden geçmedi: ΔE 4.0).
 *   Turuncu açık zeminde 3:1'in altında → değerler her zaman etiket/tablo ile de gösterilir.
 * - Boş: nötr açık gri (yokluk), etiketli.
 */
export const VIZ = {
  student: "#257de0",
  studentSoft: "#cce3fd",
  average: "#8c8c8c",
  correct: "#257de0",
  wrong: "#f47230",
  blank: "#d4d4d4",
  grid: "#ececec",
  axis: "#666666",
  text: "#191919",
  textMuted: "#666666",
  surface: "#ffffff",
  good: "#0aac23",
  critical: "#dc3c3d",
} as const

export const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 })
export const pct = (rate: number) => `%${Math.round(rate * 100)}`

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })
}

export function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })
}

export function signed(n: number): string {
  const v = nf.format(Math.abs(n))
  return n > 0 ? `+${v}` : n < 0 ? `−${v}` : "0"
}
