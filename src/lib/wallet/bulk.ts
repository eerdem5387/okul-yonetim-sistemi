import { parseAmountInput, toKurus } from "./money"
import type { ManualChannel } from "./service"

/** Excel ile toplu yükleme: satır ayrıştırma (saf; veritabanı kontrolleri API'de) */

export const BULK_MAX_ROWS = 500
export const BULK_COMMIT_CHUNK = 25

export type BulkRowInput = {
  index: number
  tc?: unknown
  amount?: unknown
  channel?: unknown
  documentNo?: unknown
  transactionDate?: unknown
  note?: unknown
}

export type ParsedBulkRow = {
  index: number
  tc: string
  amountKurus: number | null
  channel: ManualChannel | null
  documentNo: string | null
  transactionDate: Date | null
  note: string | null
  errors: string[]
}

const CHANNEL_WORDS: Record<string, ManualChannel> = {
  havale: "BANK_TRANSFER",
  eft: "BANK_TRANSFER",
  fast: "BANK_TRANSFER",
  banka: "BANK_TRANSFER",
  "havale/eft": "BANK_TRANSFER",
  bank_transfer: "BANK_TRANSFER",
  nakit: "CASH",
  cash: "CASH",
  pos: "CARD_TERMINAL",
  "pos cihazı": "CARD_TERMINAL",
  "kredi kartı": "CARD_TERMINAL",
  kart: "CARD_TERMINAL",
  card_terminal: "CARD_TERMINAL",
  diğer: "OTHER",
  diger: "OTHER",
  other: "OTHER",
}

export function parseChannel(value: unknown): ManualChannel | null {
  if (value === null || value === undefined || String(value).trim() === "") return "BANK_TRANSFER"
  const key = String(value).trim().toLocaleLowerCase("tr")
  return CHANNEL_WORDS[key] ?? null
}

export function parseBulkAmount(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null
    try {
      return toKurus(Math.round(value * 100) / 100)
    } catch {
      return null
    }
  }
  if (typeof value !== "string") return null
  const k = parseAmountInput(value)
  return k && k > 0 ? k : null
}

/** "15.12.2026", "2026-12-15" veya Excel tarih hücresi (ISO metin olarak gelir) */
export function parseBulkDate(value: unknown): Date | null | "invalid" {
  if (value === null || value === undefined || String(value).trim() === "") return null
  const text = String(value).trim()
  const tr = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text)
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text)
  let y: number, m: number, d: number
  if (tr) [y, m, d] = [Number(tr[3]), Number(tr[2]), Number(tr[1])]
  else if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])]
  else return "invalid"
  if (m < 1 || m > 12 || d < 1 || d > 31) return "invalid"
  const date = new Date(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T12:00:00+03:00`)
  return Number.isNaN(date.getTime()) ? "invalid" : date
}

function text(value: unknown, max: number): string | null {
  if (value === null || value === undefined) return null
  const t = String(value).trim()
  return t ? t.slice(0, max) : null
}

export function parseBulkRow(row: BulkRowInput): ParsedBulkRow {
  const errors: string[] = []
  const tc = String(row.tc ?? "").replace(/\D/g, "")
  if (tc.length !== 11) errors.push("TC 11 haneli olmalı")
  const amountKurus = parseBulkAmount(row.amount)
  if (amountKurus === null) errors.push("Tutar geçersiz")
  const channel = parseChannel(row.channel)
  if (!channel) errors.push("Ödeme yöntemi tanınmadı (Havale, Nakit, POS, Diğer)")
  const documentNo = text(row.documentNo, 100)
  if ((channel === "BANK_TRANSFER" || channel === "CARD_TERMINAL") && !documentNo) {
    errors.push("Dekont / slip numarası zorunlu")
  }
  const note = text(row.note, 500)
  if (channel === "OTHER" && !note) errors.push("Diğer yöntemde açıklama zorunlu")
  const date = parseBulkDate(row.transactionDate)
  if (date === "invalid") errors.push("Tarih geçersiz (GG.AA.YYYY)")
  return {
    index: row.index,
    tc,
    amountKurus,
    channel,
    documentNo,
    transactionDate: date === "invalid" ? null : date,
    note,
    errors,
  }
}

/** Aynı dosyada tekrar eden belge numaraları */
export function markDuplicateDocuments(rows: ParsedBulkRow[]): void {
  const seen = new Map<string, number>()
  for (const row of rows) {
    if (!row.documentNo || !row.channel) continue
    const key = `${row.channel}:${row.documentNo}`
    const first = seen.get(key)
    if (first !== undefined) row.errors.push(`Belge no dosyada tekrar ediyor (satır ${first + 1})`)
    else seen.set(key, row.index)
  }
}
