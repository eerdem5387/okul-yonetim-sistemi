import assert from "node:assert/strict"
import { istanbulDay } from "../day"
import { WalletError } from "../errors"
import { formatTL, fromKurus, parseAmountInput, toKurus } from "../money"
import {
  applyEntry,
  buildCart,
  checkCharge,
  generatePaymentCode,
  MAX_ITEM_QUANTITY,
  normalizeCardUid,
  remainingFor,
  sumSpent,
} from "../rules"

function throwsCode(fn: () => unknown, code: string) {
  assert.throws(fn, (e: unknown) => e instanceof WalletError && e.code === code)
}

// ── money ───────────────────────────────────────────────────────────────────

assert.equal(toKurus("12.5"), 1250)
assert.equal(toKurus("12.50"), 1250)
assert.equal(toKurus("0.01"), 1)
assert.equal(toKurus("-3.20"), -320)
assert.equal(toKurus(12.5), 1250)
assert.equal(toKurus(0.1), 10)
assert.equal(toKurus({ toFixed: (d: number) => (19.99).toFixed(d) }), 1999)
assert.equal(toKurus("-0"), 0)
assert.throws(() => toKurus("1.005"))
assert.throws(() => toKurus("abc"))
assert.throws(() => toKurus(Number.NaN))
assert.throws(() => toKurus(1e-7))

assert.equal(fromKurus(1250), "12.50")
assert.equal(fromKurus(5), "0.05")
assert.equal(fromKurus(-320), "-3.20")
assert.equal(fromKurus(0), "0.00")
assert.throws(() => fromKurus(1.5))
for (const k of [0, 1, 99, 100, 12345, -7, -12345, 999_999_999_999]) assert.equal(toKurus(fromKurus(k)), k)

assert.equal(formatTL(1250), "12,50 ₺")
assert.equal(formatTL(123456), "1.234,56 ₺")
assert.equal(formatTL(100000000), "1.000.000,00 ₺")
assert.equal(formatTL(-500), "−5,00 ₺")

assert.equal(parseAmountInput("12,50"), 1250)
assert.equal(parseAmountInput("12.50"), 1250)
assert.equal(parseAmountInput("1.250,00"), 125000)
assert.equal(parseAmountInput("1.250"), 125000)
assert.equal(parseAmountInput("250"), 25000)
assert.equal(parseAmountInput(" 300 ₺ "), 30000)
assert.equal(parseAmountInput("12,"), null)
assert.equal(parseAmountInput("12,345"), null)
assert.equal(parseAmountInput("-5"), null)
assert.equal(parseAmountInput(""), null)
assert.equal(parseAmountInput("1,2,3"), null)

// ── gün sınırı (Türkiye saati) ──────────────────────────────────────────────

// 12 Aralık 23:30 UTC = 13 Aralık 02:30 Türkiye
let day = istanbulDay(new Date("2026-12-12T23:30:00Z"))
assert.equal(day.key, "2026-12-13")
assert.equal(day.start.toISOString(), "2026-12-12T21:00:00.000Z")
assert.equal(day.end.toISOString(), "2026-12-13T21:00:00.000Z")
// 12 Aralık 20:59 UTC = 23:59 Türkiye, hâlâ 12'si
day = istanbulDay(new Date("2026-12-12T20:59:59Z"))
assert.equal(day.key, "2026-12-12")
// Yaz ayında da +03:00 (yaz saati uygulaması yok)
assert.equal(istanbulDay(new Date("2026-07-01T10:00:00Z")).start.toISOString(), "2026-06-30T21:00:00.000Z")

// ── sepet ───────────────────────────────────────────────────────────────────

const cart = buildCart([
  { productId: "p1", name: "Tost", unitKurus: 4500, quantity: 2, vatRate: 10 },
  { productId: "p2", name: "Ayran", unitKurus: 1500, quantity: 1, vatRate: 10 },
])
assert.equal(cart.totalKurus, 10500)
assert.equal(cart.lines[0].lineKurus, 9000)
throwsCode(() => buildCart([]), "EMPTY_CART")
throwsCode(() => buildCart([{ productId: "p", name: "Su", unitKurus: 0, quantity: 1, vatRate: 0 }]), "EMPTY_CART")
throwsCode(() => buildCart([{ productId: "p", name: "Su", unitKurus: 500, quantity: 0, vatRate: 0 }]), "INVALID_ITEM")
throwsCode(
  () => buildCart([{ productId: "p", name: "Su", unitKurus: 500, quantity: MAX_ITEM_QUANTITY + 1, vatRate: 0 }]),
  "INVALID_ITEM"
)
throwsCode(() => buildCart([{ productId: "p", name: "Su", unitKurus: 500, quantity: 1.5, vatRate: 0 }]), "INVALID_ITEM")
throwsCode(() => buildCart([{ productId: "p", name: "Su", unitKurus: -1, quantity: 1, vatRate: 0 }]), "INVALID_ITEM")

// ── limitler ────────────────────────────────────────────────────────────────

const KANTIN = "sp_kantin"
const OYUN = "sp_oyun_salonu"
const noSpend = { totalKurus: 0, bySalePoint: {} }

// Limit yok: yalnızca bakiye
assert.deepEqual(checkCharge({ balanceKurus: 5000, cartKurus: 5000, salePointId: KANTIN, limits: [], spentToday: noSpend }), {
  ok: true,
  remaining: { balanceKurus: 5000, dailyKurus: null, salePointDailyKurus: null },
})
let d = checkCharge({ balanceKurus: 4999, cartKurus: 5000, salePointId: KANTIN, limits: [], spentToday: noSpend })
assert.equal(d.ok, false)
assert.equal(!d.ok && d.code, "INSUFFICIENT_BALANCE")

// Oyun salonunda günde en fazla 100 ₺; bugün 80 ₺ harcanmış
const limits = [
  { salePointId: OYUN, dailyKurus: 10000 },
  { salePointId: null, dailyKurus: 25000 },
]
const spent = sumSpent([
  { salePointId: OYUN, totalKurus: 8000 },
  { salePointId: KANTIN, totalKurus: 12000 },
])
assert.deepEqual(spent, { totalKurus: 20000, bySalePoint: { [OYUN]: 8000, [KANTIN]: 12000 } })
d = checkCharge({ balanceKurus: 100000, cartKurus: 2000, salePointId: OYUN, limits, spentToday: spent })
assert.equal(d.ok, true) // tam sınır: 80 + 20 = 100
d = checkCharge({ balanceKurus: 100000, cartKurus: 2001, salePointId: OYUN, limits, spentToday: spent })
assert.equal(!d.ok && d.code, "SALE_POINT_DAILY_LIMIT")
// Kantinde alan limiti yok, ama toplam günlük 250 ₺: 200 harcanmış, 50 kaldı
d = checkCharge({ balanceKurus: 100000, cartKurus: 5000, salePointId: KANTIN, limits, spentToday: spent })
assert.equal(d.ok, true)
d = checkCharge({ balanceKurus: 100000, cartKurus: 5001, salePointId: KANTIN, limits, spentToday: spent })
assert.equal(!d.ok && d.code, "DAILY_LIMIT")
assert.deepEqual(d.remaining, { balanceKurus: 100000, dailyKurus: 5000, salePointDailyKurus: null })
// Bakiye yetersizliği limitten önce söylenir
d = checkCharge({ balanceKurus: 1000, cartKurus: 9000, salePointId: OYUN, limits, spentToday: spent })
assert.equal(!d.ok && d.code, "INSUFFICIENT_BALANCE")
// Limiti aşmış (ör. çevrimdışı satış sonrası) kalanı eksi göstermez
assert.deepEqual(
  remainingFor({ balanceKurus: 0, salePointId: OYUN, limits, spentToday: { totalKurus: 30000, bySalePoint: { [OYUN]: 12000 } } }),
  { balanceKurus: 0, dailyKurus: 0, salePointDailyKurus: 0 }
)
// Sıfır limit = o alanda harcama kapalı
d = checkCharge({ balanceKurus: 100000, cartKurus: 1, salePointId: OYUN, limits: [{ salePointId: OYUN, dailyKurus: 0 }], spentToday: noSpend })
assert.equal(!d.ok && d.code, "SALE_POINT_DAILY_LIMIT")

// ── defter ──────────────────────────────────────────────────────────────────

assert.equal(applyEntry(1000, 500), 1500)
assert.equal(applyEntry(1000, -1000), 0)
throwsCode(() => applyEntry(1000, -1001), "INSUFFICIENT_BALANCE")
assert.equal(applyEntry(1000, -1500, { allowNegative: true }), -500)
throwsCode(() => applyEntry(1000, 0), "INVALID_AMOUNT")
throwsCode(() => applyEntry(1000, 1.5), "INVALID_AMOUNT")
// Eksi bakiyeye yükleme her zaman yapılabilir
assert.equal(applyEntry(-500, 200), -300)

// Rastgele işlem dizisi: her adımda bakiye = defter toplamı, kabul edilen hiçbir hareket bakiyeyi
// (çevrimdışı olmadıkça) eksiye düşürmez.
let seed = 42
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}
for (let wallet = 0; wallet < 200; wallet++) {
  let balance = 0
  const ledger: number[] = []
  for (let step = 0; step < 50; step++) {
    const r = rand()
    const offline = r > 0.95
    const amount = r < 0.3 ? Math.floor(rand() * 50000) + 1 : -(Math.floor(rand() * 20000) + 1)
    try {
      balance = applyEntry(balance, amount, { allowNegative: offline })
      ledger.push(amount)
    } catch (e) {
      assert.ok(e instanceof WalletError && e.code === "INSUFFICIENT_BALANCE")
      assert.ok(amount < 0 && balance + amount < 0 && !offline)
    }
    assert.equal(balance, ledger.reduce((s, a) => s + a, 0))
  }
}

// ── kart numarası, ödeme kodu ───────────────────────────────────────────────

assert.equal(normalizeCardUid(" 04:a2:3b:1c "), "04A23B1C")
assert.equal(normalizeCardUid("0012345678\n"), "0012345678")
assert.equal(normalizeCardUid("04-A2-3B-1C"), "04A23B1C")
throwsCode(() => normalizeCardUid("abc"), "INVALID_CARD_UID")
throwsCode(() => normalizeCardUid("04A2 ZZ"), "INVALID_CARD_UID")

for (let i = 0; i < 1000; i++) assert.match(generatePaymentCode(rand), /^K[2-9A-HJKMNP-Z]{5}$/)
assert.equal(generatePaymentCode(() => 0), "K22222")
assert.equal(generatePaymentCode(() => 0.9999), "KZZZZZ")

console.log("wallet rules: ok")
