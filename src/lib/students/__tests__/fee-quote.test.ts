import assert from "node:assert/strict"
import { formatFee, isEarlyRegistration, parseFeeInput } from "../fee-quote"

for (const [input, expected] of [
  ["425000", "425000"],
  ["425.000", "425000"],
  ["1.250.000", "1250000"],
  [" 425.000 TL", "425000"],
  ["₺425.000", "425000"],
  ["425.000,50", "425000.50"],
  ["425000,5", "425000.50"],
  ["425.000,00", "425000"],
  ["", null],
  ["  ", null],
  [null, null],
  // Yanlış okunabilecek yazımlar kaydedilmez
  ["425.5", undefined],
  ["425,000", undefined],
  ["425.00", undefined],
  ["0", undefined],
  ["-5000", undefined],
  ["dört yüz bin", undefined],
] as const) {
  assert.equal(parseFeeInput(input), expected, String(input))
}
assert.equal(formatFee("425000"), "425.000")
assert.equal(formatFee("425000.50"), "425.000,50")
assert.equal(formatFee(null), "")
// Formda gösterilen değer yeniden kaydedilince değişmez
for (const v of ["425000", "425000.50", "1250000", "999"]) assert.equal(parseFeeInput(formatFee(v)), v)
assert.equal(isEarlyRegistration(new Date("2027-01-25T23:59:00+03:00")), true)
assert.equal(isEarlyRegistration(new Date("2027-01-26T00:00:00+03:00")), false)
console.log("fee-quote: tüm testler geçti")
