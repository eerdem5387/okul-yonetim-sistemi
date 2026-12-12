/**
 * Cüzdan para hesapları kuruş (tamsayı) üzerinden yapılır; ondalıklı sayı (float) hiç kullanılmaz.
 * Veritabanında tutarlar Decimal(12,2) TL olarak durur; okurken `toKurus`, yazarken `fromKurus`.
 * (Prisma'sız: hem sunucu hem tarayıcı kullanabilir.)
 */

/** Decimal(12,2) sütununa sığan en büyük tutar (kuruş) */
export const MAX_KURUS = 999_999_999_999

type DecimalLike = { toFixed: (digits: number) => string }

const PLAIN_AMOUNT = /^(-)?(\d+)(?:\.(\d{1,2}))?$/

/**
 * TL tutarını kuruşa çevirir. Kabul edilenler: Prisma Decimal, "12.5", "12.50", 12.5 (en fazla 2 ondalık).
 * Daha fazla ondalık veya geçersiz değer hata fırlatır (yuvarlama yapılmaz).
 */
export function toKurus(value: DecimalLike | string | number): number {
  let text: string
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError(`Geçersiz tutar: ${value}`)
    text = String(value)
    // 1e-7 gibi bilimsel gösterimler ondalık kuralına uymaz
    if (/e/i.test(text)) throw new RangeError(`Geçersiz tutar: ${value}`)
  } else if (typeof value === "string") {
    text = value.trim()
  } else {
    text = value.toFixed(2)
  }
  const m = PLAIN_AMOUNT.exec(text)
  if (!m) throw new RangeError(`Geçersiz tutar: ${text}`)
  const lira = Number(m[2])
  const kurus = Number((m[3] ?? "").padEnd(2, "0"))
  const total = lira * 100 + kurus
  if (!Number.isSafeInteger(total) || total > MAX_KURUS) throw new RangeError(`Tutar çok büyük: ${text}`)
  return m[1] && total !== 0 ? -total : total
}

/** Kuruşu veritabanına yazılacak TL metnine çevirir ("1250" → "12.50"); Prisma Decimal alanı metin kabul eder. */
export function fromKurus(kurus: number): string {
  assertKurus(kurus)
  const sign = kurus < 0 ? "-" : ""
  const abs = Math.abs(kurus)
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`
}

/** Ekranda gösterim: 1250 → "12,50 ₺", 123456 → "1.234,56 ₺" */
export function formatTL(kurus: number): string {
  assertKurus(kurus)
  const sign = kurus < 0 ? "−" : ""
  const abs = Math.abs(kurus)
  const lira = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  return `${sign}${lira},${String(abs % 100).padStart(2, "0")} ₺`
}

/**
 * Kullanıcının yazdığı tutarı kuruşa çevirir: "12,50", "12.50", "1.250,00", "1250" → kuruş.
 * Geçersizse null. Negatif kabul edilmez.
 */
export function parseAmountInput(input: string): number | null {
  const raw = input.trim().replace(/\s|₺|TL/gi, "")
  if (!raw) return null
  let normalized: string
  if (raw.includes(",")) {
    // Türkçe biçim: nokta binlik ayırıcı, virgül ondalık
    if ((raw.match(/,/g) ?? []).length > 1) return null
    const [intPart, frac] = raw.split(",")
    if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(intPart)) return null
    normalized = `${intPart.replace(/\./g, "")}.${frac}`
  } else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) {
    // "1.250" → binlik ayırıcı (bin iki yüz elli)
    normalized = raw.replace(/\./g, "")
  } else {
    normalized = raw
  }
  try {
    const k = toKurus(normalized)
    return k >= 0 ? k : null
  } catch {
    return null
  }
}

function assertKurus(kurus: number) {
  if (!Number.isSafeInteger(kurus)) throw new RangeError(`Kuruş tamsayı olmalı: ${kurus}`)
}
