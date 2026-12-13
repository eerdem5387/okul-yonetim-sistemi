import assert from "node:assert/strict"
import { bucketKeys, buildPeriodTable, rowBalances, totalsOf, validateRange, vatOf, type LedgerGroup } from "../reports-rules"

assert.deepEqual(bucketKeys("2026-12-30", "2027-01-02", "day"), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"])
assert.deepEqual(bucketKeys("2026-11-15", "2027-01-02", "month"), ["2026-11", "2026-12", "2027-01"])

const g = (day: string, type: LedgerGroup["type"], amountKurus: number, extra: Partial<LedgerGroup> = {}): LedgerGroup => ({
  day,
  type,
  amountKurus,
  salePointId: null,
  channel: null,
  count: 1,
  ...extra,
})
const groups: LedgerGroup[] = [
  g("2026-12-01", "OPENING", 5000, { channel: "MIGRATION" }),
  g("2026-12-01", "TOPUP", 20000, { channel: "CASH" }),
  g("2026-12-01", "TOPUP", 10000, { channel: "VPOS" }),
  g("2026-12-01", "SALE", -4500, { salePointId: "kantin" }),
  g("2026-12-01", "SALE", -3000, { salePointId: "kafe" }),
  g("2026-12-02", "SALE_VOID", 1500, { salePointId: "kantin" }),
  g("2026-12-02", "TOPUP_VOID", -10000, { channel: "VPOS" }),
  g("2026-12-02", "ADJUST", -200),
  g("2026-12-02", "TRANSFER_OUT", -1000),
  g("2026-12-02", "TRANSFER_IN", 1000),
  g("2026-12-03", "REFUND", -2000),
]
const rows = buildPeriodTable(100000, groups, bucketKeys("2026-12-01", "2026-12-04", "day"), "day")
assert.equal(rows.length, 4)
assert.equal(rows[0].openingKurus, 100000)
assert.equal(rows[0].topUpsKurus, 30000)
assert.equal(rows[0].salesKurus, 7500)
assert.deepEqual(rows[0].salesBySalePoint, { kantin: 4500, kafe: 3000 })
assert.equal(rows[0].migrationKurus, 5000)
assert.equal(rows[0].closingKurus, 127500)
assert.equal(rows[1].openingKurus, 127500)
assert.equal(rows[1].salesBySalePoint.kantin, -1500)
assert.equal(rows[1].topUpsByChannel.VPOS, -10000)
assert.equal(rows[1].transferKurus, 0)
assert.equal(rows[2].refundKurus, 2000)
assert.equal(rows[3].closingKurus, rows[2].closingKurus)
for (const r of rows) assert.ok(rowBalances(r), r.key)

// Bitti koşulu: kapanış = açılış + yüklemeler − üç alan cirosu (+ diğer kalemler)
const t = totalsOf(rows)
assert.equal(t.openingKurus, 100000)
assert.equal(t.salesKurus, 6000)
assert.equal(t.topUpsKurus, 20000)
assert.equal(t.closingKurus, 100000 + 20000 + 5000 - 6000 - 200 - 2000)

// Aylık tablo aynı kapanışı verir
const monthly = buildPeriodTable(100000, groups, bucketKeys("2026-12-01", "2026-12-04", "month"), "month")
assert.equal(monthly.length, 1)
assert.equal(monthly[0].closingKurus, t.closingKurus)

// Bozuk satır yakalanır
assert.equal(rowBalances({ ...rows[0], closingKurus: rows[0].closingKurus + 1 }), false)

assert.equal(vatOf(11000, 10), 1000)
assert.equal(vatOf(12000, 20), 2000)
assert.equal(vatOf(5000, 0), 0)

assert.deepEqual(validateRange("2026-12-01", "2026-12-31"), { from: "2026-12-01", to: "2026-12-31" })
assert.equal(typeof validateRange("2026-12-31", "2026-12-01"), "string")
assert.equal(typeof validateRange("2025-01-01", "2026-12-31"), "string")
assert.equal(typeof validateRange("x", "2026-12-31"), "string")

console.log("wallet reports: ok")
