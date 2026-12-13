import assert from "node:assert/strict"
import { createHash } from "crypto"
import {
  buildPaymentForm,
  formatAmount,
  generateOrderId,
  hashV3,
  isCapturedStatus,
  natCaseCompare,
  parseAmount,
  readApiResponse,
  readPaymentResult,
  refundXml,
  storableResponse,
  verifyResponseHash,
} from "../vpos/asseco"
import { bankRowsFromSheet, parseBankAmount, reconcile } from "../vpos/reconcile"

// Doğal, büyük/küçük harf duyarsız sıralama (PHP strnatcasecmp)
assert.deepEqual(["b", "A", "a10", "a2", "Amount"].sort(natCaseCompare), ["A", "a2", "a10", "Amount", "b"])
assert.ok(natCaseCompare("clientid", "ClientId") === 0)

// ver3: ada göre sıralı değerler | anahtar; hash/encoding hariç; "\" ve "|" kaçırılır
const params = { oid: "X1", amount: "10.00", clientid: "100", hash: "zzz", encoding: "utf-8", note: "a|b\\c" }
const plain = ["10.00", "100", "a\\|b\\\\c", "X1", "KEY\\|1"].join("|")
assert.equal(hashV3(params, "KEY|1"), createHash("sha512").update(plain, "utf8").digest("base64"))

// Tutar biçimi
assert.equal(formatAmount(125050), "1250.50")
assert.equal(formatAmount(5), "0.05")
assert.throws(() => formatAmount(0))
assert.throws(() => formatAmount(1.5))
assert.equal(parseAmount("1250.50"), 125050)
assert.equal(parseAmount("1250,5"), 125050)
assert.equal(parseAmount("1250"), 125000)
assert.equal(parseAmount("12.345"), null)
assert.equal(parseAmount(""), null)

// Sipariş numarası: harf+rakam, tekil
const o1 = generateOrderId()
assert.match(o1, /^LV\d{6}[0-9A-F]{24}$/)
assert.notEqual(o1, generateOrderId())

// Form: imza alanlardan üretilir, mağaza anahtarı forma girmez
const form = buildPaymentForm({
  gatewayUrl: "https://bank/est3Dgate",
  clientId: "100",
  storeKey: "SECRET",
  orderId: "LV1",
  amountKurus: 25000,
  okUrl: "https://app/ok",
  failUrl: "https://app/fail",
  rnd: "r",
})
assert.equal(form.fields.amount, "250.00")
assert.equal(form.fields.currency, "949")
assert.equal(form.fields.storetype, "3d_pay_hosting")
assert.ok(!Object.values(form.fields).includes("SECRET"))
const { hash, ...unsigned } = form.fields
assert.equal(hash, hashV3(unsigned, "SECRET"))

// Banka dönüşü: imza doğrulama ve sonuç
const bankReturn: Record<string, string> = {
  oid: "LV1",
  amount: "250.00",
  currency: "949",
  clientid: "100",
  Response: "Approved",
  ProcReturnCode: "00",
  mdStatus: "1",
  AuthCode: "A1",
  maskedCreditCard: "4355 08** **** 4358",
  HASHPARAMSVAL: "x",
}
bankReturn.HASH = hashV3(bankReturn, "SECRET")
assert.equal(verifyResponseHash(bankReturn, "SECRET"), true)
assert.equal(verifyResponseHash(bankReturn, "WRONG"), false)
assert.equal(verifyResponseHash({ ...bankReturn, amount: "2500.00" }, "SECRET"), false)
assert.equal(verifyResponseHash({ ...bankReturn, HASH: "" }, "SECRET"), false)
const res = readPaymentResult(bankReturn)
assert.equal(res.approved, true)
assert.equal(res.amountKurus, 25000)
assert.equal(res.orderId, "LV1")
assert.equal(readPaymentResult({ ...bankReturn, Response: "Declined", ProcReturnCode: "05" }).approved, false)
assert.equal(readPaymentResult({ ...bankReturn, ProcReturnCode: "99" }).approved, false)
assert.equal(readPaymentResult({ oid: "LV1", mdStatus: "0" }).approved, false)
// Saklanan alanlarda imza yok
assert.equal(storableResponse(bankReturn).HASH, undefined)
assert.equal(storableResponse(bankReturn).AuthCode, "A1")

// XML API
const xml = refundXml({ name: "u<", password: "p&", clientId: "100" }, "LV1", 25000)
assert.ok(xml.includes("<Name>u&lt;</Name>") && xml.includes("<Password>p&amp;</Password>"))
assert.ok(xml.includes("<Type>Credit</Type>") && xml.includes("<Total>250.00</Total>"))
const ok = readApiResponse(
  `<CC5Response><Response>Approved</Response><ProcReturnCode>00</ProcReturnCode><TransId>T1</TransId><Extra><TRANS_STAT>C</TRANS_STAT><AUTH_CODE>A1</AUTH_CODE></Extra></CC5Response>`
)
assert.equal(ok.approved, true)
assert.equal(ok.transStat, "C")
assert.equal(ok.extra.AUTH_CODE, "A1")
assert.equal(isCapturedStatus(ok), true)
const declined = readApiResponse(`<CC5Response><Response>Declined</Response><ProcReturnCode>99</ProcReturnCode><ErrMsg>Hata</ErrMsg></CC5Response>`)
assert.equal(declined.approved, false)
assert.equal(declined.errorMessage, "Hata")
assert.equal(isCapturedStatus(declined), false)

// Mutabakat
assert.equal(parseBankAmount("1.250,50"), 125050)
assert.equal(parseBankAmount("1,250.50"), 125050)
assert.equal(parseBankAmount("-100,00 TL"), -10000)
assert.equal(parseBankAmount(99.9), 9990)
assert.equal(parseBankAmount("abc"), null)
const sheet = bankRowsFromSheet([
  ["Ziraat gün sonu"],
  ["Tarih", "Sipariş No", "İşlem Tutarı", "Durum"],
  ["13.12.2026", "lv1", "250,00", "OK"],
  ["13.12.2026", "LV2", "100,00", "OK"],
  ["13.12.2026", "LV3", "50,00", "OK"],
  ["13.12.2026", "LV4", "80,00", "OK"],
  ["13.12.2026", "LV4", "-80,00", "İade"],
  ["13.12.2026", "LV9", "abc", ""],
  [null, null, null, null],
])
assert.ok(sheet)
assert.equal(sheet.rows.length, 5)
assert.equal(sheet.skipped, 1)
const r = reconcile(
  [
    { orderId: "LV1", amountKurus: 25000, status: "COMPLETED", studentName: "A", createdAt: "" },
    { orderId: "LV2", amountKurus: 10000, status: "PENDING", studentName: "B", createdAt: "" },
    { orderId: "LV3", amountKurus: 6000, status: "COMPLETED", studentName: "C", createdAt: "" },
    { orderId: "LV5", amountKurus: 7000, status: "COMPLETED", studentName: "D", createdAt: "" },
    { orderId: "LV6", amountKurus: 7000, status: "FAILED", studentName: "E", createdAt: "" },
  ],
  sheet.rows
)
assert.deepEqual(r.matched.map((x) => x.orderId), ["LV1"])
assert.deepEqual(r.notCompletedInSystem.map((x) => x.orderId), ["LV2"])
assert.deepEqual(r.amountMismatch, [{ orderId: "LV3", systemKurus: 6000, bankKurus: 5000 }])
assert.deepEqual(r.missingInBank.map((x) => x.orderId), ["LV5"])

console.log("vpos testleri geçti")
