import assert from "node:assert/strict"
import { markDuplicateDocuments, parseBulkAmount, parseBulkDate, parseBulkRow, parseChannel } from "../bulk"
import { normalizeBarcode } from "../catalog-rules"

// Yöntem: boş → havale; Türkçe kelimeler
assert.equal(parseChannel(""), "BANK_TRANSFER")
assert.equal(parseChannel(null), "BANK_TRANSFER")
assert.equal(parseChannel("Havale"), "BANK_TRANSFER")
assert.equal(parseChannel("EFT"), "BANK_TRANSFER")
assert.equal(parseChannel("NAKİT"), "CASH")
assert.equal(parseChannel("Pos"), "CARD_TERMINAL")
assert.equal(parseChannel("Diğer"), "OTHER")
assert.equal(parseChannel("çek"), null)

// Tutar: Excel sayısı veya Türkçe metin
assert.equal(parseBulkAmount(250), 25000)
assert.equal(parseBulkAmount(12.5), 1250)
assert.equal(parseBulkAmount(0.1 + 0.2), 30)
assert.equal(parseBulkAmount("1.250,50"), 125050)
assert.equal(parseBulkAmount("250 TL"), 25000)
assert.equal(parseBulkAmount(0), null)
assert.equal(parseBulkAmount(-5), null)
assert.equal(parseBulkAmount("abc"), null)
assert.equal(parseBulkAmount(null), null)

// Tarih
assert.equal(parseBulkDate(""), null)
assert.equal((parseBulkDate("15.12.2026") as Date).toISOString(), "2026-12-15T09:00:00.000Z")
assert.equal((parseBulkDate("2026-12-15") as Date).toISOString(), "2026-12-15T09:00:00.000Z")
assert.equal(parseBulkDate("15/13/2026"), "invalid")
assert.equal(parseBulkDate("dün"), "invalid")

// Satır
const ok = parseBulkRow({ index: 0, tc: "123 456 789 01", amount: 100, channel: "Havale", documentNo: "D1" })
assert.equal(ok.tc, "12345678901")
assert.deepEqual(ok.errors, [])
const noDoc = parseBulkRow({ index: 1, tc: "12345678901", amount: 100, channel: "Havale" })
assert.ok(noDoc.errors.some((e) => e.includes("Dekont")))
const cash = parseBulkRow({ index: 2, tc: "12345678901", amount: "50", channel: "Nakit" })
assert.deepEqual(cash.errors, [])
const other = parseBulkRow({ index: 3, tc: "12345678901", amount: 10, channel: "Diğer" })
assert.ok(other.errors.some((e) => e.includes("açıklama")))
const bad = parseBulkRow({ index: 4, tc: "123", amount: "x", channel: "çek", transactionDate: "32.01.2026" })
assert.equal(bad.errors.length, 4)

// Dosya içinde tekrar eden belge numarası
const rows = [
  parseBulkRow({ index: 0, tc: "12345678901", amount: 1, documentNo: "A" }),
  parseBulkRow({ index: 1, tc: "12345678902", amount: 1, documentNo: "B" }),
  parseBulkRow({ index: 2, tc: "12345678903", amount: 1, documentNo: "A" }),
]
markDuplicateDocuments(rows)
assert.deepEqual(rows.map((r) => r.errors.length), [0, 0, 1])

// Barkod
assert.equal(normalizeBarcode(" 869 0504 012345 "), "8690504012345")
assert.equal(normalizeBarcode(""), null)
assert.throws(() => normalizeBarcode("ab"))

console.log("wallet bulk: ok")
