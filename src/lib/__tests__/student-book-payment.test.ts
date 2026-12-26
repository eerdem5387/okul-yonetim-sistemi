import assert from "node:assert/strict"
import { bookCounts, bookStatusData, isStudentBookReceived, withBookStatus } from "../student-book-payment"

const s = (bookPaymentPaid: boolean | null, bookPaymentPeriodLabel: string | null, bookReceivedPeriods: string[] = []) => ({ bookPaymentPaid, bookPaymentPeriodLabel, bookReceivedPeriods })

// Geçen dönem alan, yeni dönem açılınca "Almadı"; dönem geri alınırsa eski bilgisi durur
const eski = s(true, "2026-2027")
assert.equal(isStudentBookReceived(eski, "2027-2028"), false)
assert.equal(isStudentBookReceived(eski, "2026-2027"), true)
assert.equal(withBookStatus(eski, "2027-2028").bookPaymentPaid, false)

// Etiket yazımı farklı olsa da aynı dönem
assert.deepEqual(bookStatusData(true, "2027 – 2028", null), s(true, "2027-2028"))
assert.equal(isStudentBookReceived(s(true, "2027-2028"), "2027/2028"), true)

// Dönemsiz işaret yeni dönemde sayılmaz; hiç dönem tanımlı değilse işarete bakılır
assert.equal(isStudentBookReceived(s(true, null), "2027-2028"), false)
assert.equal(isStudentBookReceived(s(true, null), null), true)

assert.deepEqual(bookCounts([eski, s(true, "2027-2028"), s(false, "2027-2028"), s(null, null)], "2027-2028"), { received: 1, notReceived: 3 })
// Yeni dönemin sözleşmesi yapılınca önceki yılın "Aldı" bilgisi kaybolmaz
const yenilenen = bookStatusData(false, "2027-2028", eski)
assert.deepEqual(yenilenen, s(false, "2027-2028", ["2026-2027"]))
assert.equal(isStudentBookReceived(yenilenen, "2026-2027"), true)
assert.equal(isStudentBookReceived(yenilenen, "2027-2028"), false)
assert.deepEqual(bookStatusData(true, "2027-2028", yenilenen), s(true, "2027-2028", ["2026-2027"]))
assert.deepEqual(bookStatusData(false, "2027-2028", s(true, "2027-2028")), s(false, "2027-2028"))
console.log("student-book-payment: tamam")
