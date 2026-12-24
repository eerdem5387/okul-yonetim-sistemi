/**
 * Kayıt yenilemede veliye gösterilen üç ücret. Öğrenci kaydında "425000" ya da "425000.50" biçiminde
 * (nokta = ondalık) saklanır; ekranda her zaman Türkçe yazımla gösterilir.
 */
export const FEE_QUOTE_FIELDS = [
  { key: "feeMeb", label: "MEB'in Belirlediği Ücret" },
  { key: "feeTransfer", label: "Havale ile Ödenecek Ücret" },
  { key: "feeCreditCard", label: "Kredi Kartı ile Ödenecek Ücret" },
] as const

export type FeeQuoteKey = (typeof FEE_QUOTE_FIELDS)[number]["key"]
export type FeeQuote = Record<FeeQuoteKey, string | null>

/** Erken kayıt indirimi havale ve kredi kartı ücretindedir; MEB ücreti normal fiyattır */
export const EARLY_FEE_KEYS: readonly FeeQuoteKey[] = ["feeTransfer", "feeCreditCard"]

/** Erken kayıt döneminin son anı: 25 Ocak 2027 gün sonu (Türkiye). Her dönem güncellenir. */
const EARLY_REGISTRATION_ENDS = new Date("2027-01-26T00:00:00+03:00")

export function isEarlyRegistration(now: Date = new Date()): boolean {
  return now < EARLY_REGISTRATION_ENDS
}

/**
 * Elle yazılan tutarı saklanacak biçime çevirir: "425.000", "425000 TL", "425.000,50".
 * Boşsa null, tutar olarak okunamıyorsa undefined döner.
 */
export function parseFeeInput(value: unknown): string | null | undefined {
  const text = String(value ?? "")
    .replace(/(₺|TL)/gi, "")
    .replace(/\s/g, "")
  if (!text) return null
  // Binlik ayırıcı ya hiç yok ya da her üç hanede bir; "425.5" gibi belirsiz yazımlar reddedilir
  const match = /^(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(text)
  if (!match) return undefined
  const lira = match[1].replace(/\./g, "").replace(/^0+(?=\d)/, "")
  if (lira.length > 9) return undefined
  const kurus = (match[2] ?? "").padEnd(2, "0")
  if (Number(lira) === 0 && Number(kurus) === 0) return undefined
  return Number(kurus) > 0 ? `${lira}.${kurus}` : lira
}

/** Saklanan tutarın Türkçe yazımı ("425.000"); boşsa "" */
export function formatFee(stored: string | null | undefined): string {
  if (!stored) return ""
  const n = Number(stored)
  if (!Number.isFinite(n)) return stored
  return new Intl.NumberFormat("tr-TR", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n)
}

/** Sözleşme ve profildeki tutarı sayıya çevirir: "425000", "425000.50", "425.000". Okunamazsa null. */
export function feeToNumber(value: unknown): number | null {
  const text = String(value ?? "").trim()
  if (/^\d+(\.\d{1,2})?$/.test(text)) return Number(text)
  const parsed = parseFeeInput(text)
  return parsed ? Number(parsed) : null
}

/** Öğrenim ücretini saklanacak biçime çevirir; burslu öğrenci için 0 kabul edilir. Boş → null, okunamıyor → undefined */
export function normalizeTuitionFee(value: unknown): string | null | undefined {
  if (!String(value ?? "").trim()) return null
  const n = feeToNumber(value)
  return n === null ? undefined : Number.isInteger(n) ? String(n) : n.toFixed(2)
}
