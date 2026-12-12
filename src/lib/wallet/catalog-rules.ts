import { WalletError } from "./errors"

/** Ürün tanımının saf kuralları (veritabanısız) */

export const VAT_RATES = [0, 1, 10, 20] as const

export function normalizeBarcode(raw: string | null | undefined): string | null {
  const t = (raw ?? "").replace(/\s+/g, "").trim()
  if (!t) return null
  if (!/^[0-9A-Za-z\-.]{3,64}$/.test(t)) throw new WalletError("INVALID_ITEM", "Barkod geçersiz.")
  return t
}
