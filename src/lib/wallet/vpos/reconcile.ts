/**
 * Günlük mutabakat: bankanın gün sonu raporundaki işlemler ile sistemdeki kartla yüklemelerin karşılaştırılması.
 * Saf fonksiyonlar (tarayıcıda da çalışır). Banka raporunun sütun adları bankaya göre değişebildiği için
 * sipariş numarası ve tutar sütunları başlıktan tahmin edilir.
 */

export type SystemVposRow = { orderId: string; amountKurus: number; status: string; studentName: string; createdAt: string }
export type BankRow = { orderId: string; amountKurus: number; raw?: Record<string, unknown> }

export type ReconcileResult = {
  matched: { orderId: string; amountKurus: number }[]
  amountMismatch: { orderId: string; systemKurus: number; bankKurus: number }[]
  /** Bankada tahsil edilmiş, sistemde tamamlanmamış: veliden para çekildi ama bakiye yüklenmedi */
  notCompletedInSystem: { orderId: string; bankKurus: number; systemStatus: string | null }[]
  /** Sistemde tamamlanmış, bankada yok: bakiye yüklendi ama banka tahsil etmemiş görünüyor */
  missingInBank: { orderId: string; systemKurus: number }[]
}

export function reconcile(system: SystemVposRow[], bank: BankRow[]): ReconcileResult {
  const bySystem = new Map(system.map((r) => [r.orderId.trim().toUpperCase(), r]))
  const bankTotals = new Map<string, number>()
  for (const b of bank) {
    const id = b.orderId.trim().toUpperCase()
    if (!id) continue
    // Aynı siparişin iadesi raporda eksi tutarla ayrı satır olabilir: net tutar alınır
    bankTotals.set(id, (bankTotals.get(id) ?? 0) + b.amountKurus)
  }
  const out: ReconcileResult = { matched: [], amountMismatch: [], notCompletedInSystem: [], missingInBank: [] }
  for (const [id, bankKurus] of bankTotals) {
    const s = bySystem.get(id)
    if (bankKurus === 0) continue
    if (!s || s.status !== "COMPLETED") {
      out.notCompletedInSystem.push({ orderId: id, bankKurus, systemStatus: s?.status ?? null })
    } else if (s.amountKurus !== bankKurus) {
      out.amountMismatch.push({ orderId: id, systemKurus: s.amountKurus, bankKurus })
    } else {
      out.matched.push({ orderId: id, amountKurus: bankKurus })
    }
  }
  for (const s of system) {
    const id = s.orderId.trim().toUpperCase()
    if (s.status === "COMPLETED" && !bankTotals.get(id)) out.missingInBank.push({ orderId: id, systemKurus: s.amountKurus })
  }
  return out
}

const ORDER_HEADERS = ["sipariş", "siparis", "order", "oid", "orderid"]
const AMOUNT_HEADERS = ["tutar", "amount", "işlem tutarı", "islem tutari", "total"]

function norm(v: unknown): string {
  return String(v ?? "")
    .toLocaleLowerCase("tr-TR")
    .replace(/\s+/g, " ")
    .trim()
}

/** Başlık satırından sipariş ve tutar sütunlarını bulur */
export function detectColumns(headers: unknown[]): { order: number; amount: number } | null {
  const h = headers.map(norm)
  const order = h.findIndex((x) => ORDER_HEADERS.some((k) => x === k || x.includes(k)))
  const amount = h.findIndex((x) => AMOUNT_HEADERS.some((k) => x === k || x.startsWith(k)))
  return order >= 0 && amount >= 0 ? { order, amount } : null
}

/** "1.250,50" / "1250.50" / 1250.5 / "-100,00" → kuruş */
export function parseBankAmount(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) : null
  let t = String(v ?? "").replace(/\s|TL|₺|TRY/gi, "")
  if (!t) return null
  if (t.includes(",") && t.includes(".")) {
    t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "")
  } else if (t.includes(",")) {
    t = t.replace(",", ".")
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null
  const neg = t.startsWith("-")
  const [lira, frac = ""] = t.replace("-", "").split(".")
  const k = Number(lira) * 100 + Number(frac.padEnd(2, "0"))
  return neg ? -k : k
}

/** Sayfadaki tablo (ilk satır başlık) → banka satırları; okunamayan satırlar atlanır */
export function bankRowsFromSheet(rows: unknown[][]): { rows: BankRow[]; skipped: number } | null {
  const headerIndex = rows.findIndex((r) => detectColumns(r) !== null)
  if (headerIndex < 0) return null
  const cols = detectColumns(rows[headerIndex])!
  const out: BankRow[] = []
  let skipped = 0
  for (const r of rows.slice(headerIndex + 1)) {
    const orderId = String(r[cols.order] ?? "").trim()
    const amount = parseBankAmount(r[cols.amount])
    if (!orderId && amount === null) continue
    if (!orderId || amount === null) {
      skipped++
      continue
    }
    out.push({ orderId, amountKurus: amount })
  }
  return { rows: out, skipped }
}
