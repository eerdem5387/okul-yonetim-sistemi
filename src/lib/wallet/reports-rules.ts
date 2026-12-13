/**
 * Kartlı ödeme raporlarının saf hesapları (veritabanı yok, tarayıcıda da çalışır).
 *
 * Para tabloları defterden (wallet_entries) kurulur: dönem başı bakiye + dönem hareketleri = dönem sonu bakiye.
 * Bakiye okulun velilere borcudur (harcanmamış yükleme).
 */

export type EntryType =
  | "OPENING"
  | "TOPUP"
  | "TOPUP_VOID"
  | "SALE"
  | "SALE_VOID"
  | "ADJUST"
  | "REFUND"
  | "TRANSFER_IN"
  | "TRANSFER_OUT"

/** Defterden gruplanmış satır: gün (YYYY-MM-DD), tür, alan, kanal, işaretli toplam (kuruş) */
export type LedgerGroup = {
  day: string
  type: EntryType
  salePointId: string | null
  channel: string | null
  amountKurus: number
  count: number
}

export type Bucket = "day" | "month"

export type PeriodRow = {
  key: string
  openingKurus: number
  /** Net yükleme (yükleme − yükleme iptali), kanal bazında */
  topUpsByChannel: Record<string, number>
  topUpsKurus: number
  /** Net ciro (satış − satış iptali), alan bazında; pozitif sayı */
  salesBySalePoint: Record<string, number>
  salesKurus: number
  /** Eski sistemden açılış aktarımı */
  migrationKurus: number
  /** Düzeltmeler (+/−) */
  adjustKurus: number
  /** Veliye iade (kapanış); negatif değil, düşülen tutar */
  refundKurus: number
  /** Kardeş aktarımları: toplamda sıfır olmalı */
  transferKurus: number
  closingKurus: number
}

export function bucketKey(day: string, bucket: Bucket): string {
  return bucket === "month" ? day.slice(0, 7) : day
}

/** Dönemdeki tüm gün ya da ay anahtarları (boş günler de tabloda görünsün) */
export function bucketKeys(fromDay: string, toDay: string, bucket: Bucket): string[] {
  const out: string[] = []
  const d = new Date(`${fromDay}T00:00:00Z`)
  const end = new Date(`${toDay}T00:00:00Z`)
  while (d <= end) {
    const key = bucketKey(d.toISOString().slice(0, 10), bucket)
    if (out[out.length - 1] !== key) out.push(key)
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

export function buildPeriodTable(openingKurus: number, groups: LedgerGroup[], keys: string[], bucket: Bucket): PeriodRow[] {
  const byKey = new Map<string, LedgerGroup[]>()
  for (const g of groups) {
    const k = bucketKey(g.day, bucket)
    if (!byKey.has(k)) byKey.set(k, [])
    byKey.get(k)!.push(g)
  }
  let balance = openingKurus
  return keys.map((key) => {
    const row: PeriodRow = {
      key,
      openingKurus: balance,
      topUpsByChannel: {},
      topUpsKurus: 0,
      salesBySalePoint: {},
      salesKurus: 0,
      migrationKurus: 0,
      adjustKurus: 0,
      refundKurus: 0,
      transferKurus: 0,
      closingKurus: 0,
    }
    let net = 0
    for (const g of byKey.get(key) ?? []) {
      net += g.amountKurus
      switch (g.type) {
        case "TOPUP":
        case "TOPUP_VOID": {
          const ch = g.channel ?? "OTHER"
          row.topUpsByChannel[ch] = (row.topUpsByChannel[ch] ?? 0) + g.amountKurus
          row.topUpsKurus += g.amountKurus
          break
        }
        case "SALE":
        case "SALE_VOID": {
          const sp = g.salePointId ?? "?"
          row.salesBySalePoint[sp] = (row.salesBySalePoint[sp] ?? 0) - g.amountKurus
          row.salesKurus -= g.amountKurus
          break
        }
        case "OPENING":
          row.migrationKurus += g.amountKurus
          break
        case "ADJUST":
          row.adjustKurus += g.amountKurus
          break
        case "REFUND":
          row.refundKurus -= g.amountKurus
          break
        case "TRANSFER_IN":
        case "TRANSFER_OUT":
          row.transferKurus += g.amountKurus
          break
      }
    }
    balance += net
    row.closingKurus = balance
    return row
  })
}

/** Eşitlik: kapanış = açılış + yükleme + aktarım + düzeltme + kardeş aktarımı − ciro − iade */
export function rowBalances(r: PeriodRow): boolean {
  return (
    r.closingKurus ===
    r.openingKurus + r.topUpsKurus + r.migrationKurus + r.adjustKurus + r.transferKurus - r.salesKurus - r.refundKurus
  )
}

export type PeriodTotals = Omit<PeriodRow, "key">

export function totalsOf(rows: PeriodRow[]): PeriodTotals {
  const t: PeriodTotals = {
    openingKurus: rows[0]?.openingKurus ?? 0,
    topUpsByChannel: {},
    topUpsKurus: 0,
    salesBySalePoint: {},
    salesKurus: 0,
    migrationKurus: 0,
    adjustKurus: 0,
    refundKurus: 0,
    transferKurus: 0,
    closingKurus: rows[rows.length - 1]?.closingKurus ?? 0,
  }
  for (const r of rows) {
    for (const [k, v] of Object.entries(r.topUpsByChannel)) t.topUpsByChannel[k] = (t.topUpsByChannel[k] ?? 0) + v
    for (const [k, v] of Object.entries(r.salesBySalePoint)) t.salesBySalePoint[k] = (t.salesBySalePoint[k] ?? 0) + v
    t.topUpsKurus += r.topUpsKurus
    t.salesKurus += r.salesKurus
    t.migrationKurus += r.migrationKurus
    t.adjustKurus += r.adjustKurus
    t.refundKurus += r.refundKurus
    t.transferKurus += r.transferKurus
  }
  return t
}

/** KDV dahil tutardan KDV: tutar × oran / (100 + oran), kuruşa yuvarlanır */
export function vatOf(grossKurus: number, ratePercent: number): number {
  if (ratePercent <= 0) return 0
  return Math.round((grossKurus * ratePercent) / (100 + ratePercent))
}

export const MAX_REPORT_DAYS = 400

export function validateRange(from: string | null, to: string | null): { from: string; to: string } | string {
  const re = /^\d{4}-\d{2}-\d{2}$/
  if (!from || !to || !re.test(from) || !re.test(to)) return "Tarih aralığı geçersiz."
  if (Number.isNaN(Date.parse(`${from}T00:00:00Z`)) || Number.isNaN(Date.parse(`${to}T00:00:00Z`))) return "Tarih geçersiz."
  if (from > to) return "Başlangıç, bitişten sonra olamaz."
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1
  if (days > MAX_REPORT_DAYS) return `En fazla ${MAX_REPORT_DAYS} günlük rapor alınabilir.`
  return { from, to }
}
