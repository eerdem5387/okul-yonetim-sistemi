/**
 * Cüzdanın saf kuralları: sepet hesabı, limit kontrolü ve defter hareketinin bakiyeye etkisi.
 * Veritabanına dokunmaz; servis (service.ts) ve kasa uygulaması aynı kuralları kullanır.
 * Tüm tutarlar kuruştur.
 */
import { WalletError } from "./errors"
import { MAX_KURUS } from "./money"

/** Tek kalemde en fazla adet: yanlışlıkla 100 adet girilmesine karşı */
export const MAX_ITEM_QUANTITY = 99
/** Tek sepette en fazla kalem sayısı */
export const MAX_CART_LINES = 50

// ── Sepet ───────────────────────────────────────────────────────────────────

export type CartLineInput = {
  productId: string | null
  name: string
  unitKurus: number
  quantity: number
  /** KDV oranı yüzde olarak (ör. 10) */
  vatRate: number
}

export type CartLine = CartLineInput & { lineKurus: number }

export type Cart = { lines: CartLine[]; totalKurus: number }

export function buildCart(inputs: CartLineInput[]): Cart {
  if (inputs.length === 0) throw new WalletError("EMPTY_CART", "Sepet boş.")
  if (inputs.length > MAX_CART_LINES) {
    throw new WalletError("INVALID_ITEM", `Bir sepette en fazla ${MAX_CART_LINES} kalem olabilir.`)
  }
  const lines = inputs.map((line) => {
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_ITEM_QUANTITY) {
      throw new WalletError("INVALID_ITEM", `${line.name}: adet 1 ile ${MAX_ITEM_QUANTITY} arasında olmalı.`)
    }
    if (!Number.isSafeInteger(line.unitKurus) || line.unitKurus < 0) {
      throw new WalletError("INVALID_ITEM", `${line.name}: fiyat geçersiz.`)
    }
    return { ...line, lineKurus: line.unitKurus * line.quantity }
  })
  const totalKurus = lines.reduce((sum, l) => sum + l.lineKurus, 0)
  if (totalKurus <= 0) throw new WalletError("EMPTY_CART", "Sepet tutarı sıfır olamaz.")
  if (totalKurus > MAX_KURUS) throw new WalletError("AMOUNT_TOO_LARGE", "Sepet tutarı çok büyük.")
  return { lines, totalKurus }
}

// ── Limitler ────────────────────────────────────────────────────────────────

/** salePointId null = toplam günlük limit; dolu = o alanın günlük limiti */
export type DailyLimit = { salePointId: string | null; dailyKurus: number }

export type SpentToday = {
  totalKurus: number
  bySalePoint: Record<string, number>
}

export type ChargeCheckInput = {
  balanceKurus: number
  cartKurus: number
  salePointId: string
  limits: DailyLimit[]
  spentToday: SpentToday
}

export type ChargeDecision =
  | { ok: true; remaining: Remaining }
  | {
      ok: false
      code: "INSUFFICIENT_BALANCE" | "DAILY_LIMIT" | "SALE_POINT_DAILY_LIMIT"
      message: string
      remaining: Remaining
    }

/** Kasada gösterilen kalanlar (sepet düşülmeden önce). Limit yoksa null. */
export type Remaining = {
  balanceKurus: number
  dailyKurus: number | null
  salePointDailyKurus: number | null
}

export function remainingFor(input: Omit<ChargeCheckInput, "cartKurus">): Remaining {
  const total = input.limits.find((l) => l.salePointId === null)
  const point = input.limits.find((l) => l.salePointId === input.salePointId)
  const spentHere = input.spentToday.bySalePoint[input.salePointId] ?? 0
  return {
    balanceKurus: input.balanceKurus,
    dailyKurus: total ? Math.max(0, total.dailyKurus - input.spentToday.totalKurus) : null,
    salePointDailyKurus: point ? Math.max(0, point.dailyKurus - spentHere) : null,
  }
}

/**
 * Sepetin bu öğrenciye satılıp satılamayacağı. Sıra: önce bakiye, sonra alan limiti, sonra toplam limit
 * (kasada kantinciye en anlaşılır neden gösterilsin diye).
 */
export function checkCharge(input: ChargeCheckInput): ChargeDecision {
  const remaining = remainingFor(input)
  if (input.cartKurus > input.balanceKurus) {
    return { ok: false, code: "INSUFFICIENT_BALANCE", message: "Bakiye yetersiz.", remaining }
  }
  if (remaining.salePointDailyKurus !== null && input.cartKurus > remaining.salePointDailyKurus) {
    return {
      ok: false,
      code: "SALE_POINT_DAILY_LIMIT",
      message: "Velinin bu alan için koyduğu günlük limit aşılıyor.",
      remaining,
    }
  }
  if (remaining.dailyKurus !== null && input.cartKurus > remaining.dailyKurus) {
    return { ok: false, code: "DAILY_LIMIT", message: "Velinin koyduğu günlük harcama limiti aşılıyor.", remaining }
  }
  return { ok: true, remaining }
}

/** Satışları (iptal edilmemiş) alan bazında toplar */
export function sumSpent(sales: { salePointId: string; totalKurus: number }[]): SpentToday {
  const bySalePoint: Record<string, number> = {}
  let totalKurus = 0
  for (const s of sales) {
    bySalePoint[s.salePointId] = (bySalePoint[s.salePointId] ?? 0) + s.totalKurus
    totalKurus += s.totalKurus
  }
  return { totalKurus, bySalePoint }
}

// ── Defter ──────────────────────────────────────────────────────────────────

/**
 * Bir hareketin bakiyeye etkisi. amountKurus işaretlidir (+ artırır, − azaltır).
 * allowNegative yalnızca çevrimdışı yapılmış satışların sonradan işlenmesinde kullanılır:
 * satış kasada gerçekten olmuştur, reddedilemez.
 */
export function applyEntry(balanceKurus: number, amountKurus: number, options: { allowNegative?: boolean } = {}): number {
  if (!Number.isSafeInteger(amountKurus) || amountKurus === 0) {
    throw new WalletError("INVALID_AMOUNT", "Hareket tutarı sıfır olamaz.")
  }
  const next = balanceKurus + amountKurus
  if (Math.abs(next) > MAX_KURUS) throw new WalletError("AMOUNT_TOO_LARGE", "Tutar çok büyük.")
  if (next < 0 && amountKurus < 0 && !options.allowNegative) {
    throw new WalletError("INSUFFICIENT_BALANCE", "Bakiye yetersiz.", { balanceKurus, amountKurus })
  }
  return next
}

// ── Kart numarası ───────────────────────────────────────────────────────────

/**
 * Okuyucunun yazdığı kart numarasını tek biçime getirir: boşluk, iki nokta ve tire atılır, büyük harf.
 * 125 kHz okuyucular genelde 10 haneli ondalık, 13,56 MHz okuyucular onaltılık numara verir; ikisi de geçerli.
 */
export function normalizeCardUid(raw: string): string {
  const uid = raw.trim().replace(/[\s:-]/g, "").toUpperCase()
  if (!/^[0-9A-F]{4,32}$/.test(uid)) {
    throw new WalletError("INVALID_CARD_UID", "Kart numarası okunamadı.")
  }
  return uid
}

// ── Havale kodu ─────────────────────────────────────────────────────────────

/** Karıştırılan karakterler (0/O, 1/I/L) yok */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

/** Öğrenciye özel kısa ödeme kodu, ör. "K7M3QX". random: [0,1) üreten fonksiyon */
export function generatePaymentCode(random: () => number = Math.random): string {
  let code = "K"
  for (let i = 0; i < 5; i++) code += CODE_ALPHABET.charAt(Math.floor(random() * CODE_ALPHABET.length))
  return code
}
