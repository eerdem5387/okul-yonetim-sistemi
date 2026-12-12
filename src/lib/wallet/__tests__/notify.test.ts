import assert from "node:assert/strict"
import { crossedLowBalance, DEFAULT_PARENT_PREFS, walletMessage } from "../notify-rules"

// Eşik: yalnızca üstten (veya eşitten) altına inişte bir kez
assert.equal(crossedLowBalance(10000, 9000, 9500), true)
assert.equal(crossedLowBalance(9500, 9000, 9500), true)
assert.equal(crossedLowBalance(9000, 8000, 9500), false)
assert.equal(crossedLowBalance(10000, 9500, 9500), false)
assert.equal(crossedLowBalance(10000, 0, null), false)

const sale = { kind: "sale" as const, studentId: "s", amountKurus: 4500, balanceKurus: 5500, salePointName: "Kantin" }
// Varsayılan: harcama bildirilmez, yükleme bildirilir
assert.equal(walletMessage(sale, "Ali", DEFAULT_PARENT_PREFS), null)
const topup = walletMessage({ kind: "topup", studentId: "s", amountKurus: 20000, balanceKurus: 25500 }, "Ali", DEFAULT_PARENT_PREFS)
assert.equal(topup?.title, "Bakiye yüklendi")
assert.match(topup!.body, /200,00 ₺ yüklendi\. Güncel bakiye 255,00 ₺/)
assert.equal(
  walletMessage({ kind: "topup", studentId: "s", amountKurus: 1, balanceKurus: 1 }, "Ali", { ...DEFAULT_PARENT_PREFS, notifyTopUp: false }),
  null
)

// Her harcama açık
const each = walletMessage(sale, "Ali", { ...DEFAULT_PARENT_PREFS, notifyEachSale: true })
assert.equal(each?.title, "Harcama")
assert.match(each!.body, /Kantin'da 45,00 ₺ harcandı\. Kalan bakiye 55,00 ₺/)

// Düşük bakiye: harcama bildirimi kapalı olsa da eşik geçilince gelir (100 ₺ → 55 ₺, sınır 60 ₺)
const low = walletMessage(sale, "Ali", { ...DEFAULT_PARENT_PREFS, lowBalanceKurus: 6000 })
assert.equal(low?.title, "Bakiye azaldı")
assert.match(low!.body, /60,00 ₺ sınırının altında/)
// Zaten altındaysa tekrar gelmez
assert.equal(walletMessage({ ...sale, balanceKurus: 1000 }, "Ali", { ...DEFAULT_PARENT_PREFS, lowBalanceKurus: 6000 }), null)

console.log("wallet notify: ok")
