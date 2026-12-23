import assert from "node:assert/strict"
import { bookCounts, bookStatusData, isStudentBookReceived, withBookStatus } from "../student-book-payment"

const s = (bookPaymentPaid: boolean | null, bookPaymentPeriodLabel: string | null) => ({ bookPaymentPaid, bookPaymentPeriodLabel })

// Geçen dönem alan, yeni dönem açılınca "Almadı"; dönem geri alınırsa eski bilgisi durur
const eski = s(true, "2026-2027")
assert.equal(isStudentBookReceived(eski, "2027-2028"), false)
assert.equal(isStudentBookReceived(eski, "2026-2027"), true)
assert.equal(withBookStatus(eski, "2027-2028").bookPaymentPaid, false)

// Etiket yazımı farklı olsa da aynı dönem
assert.deepEqual(bookStatusData(true, "2027 – 2028"), s(true, "2027-2028"))
assert.equal(isStudentBookReceived(s(true, "2027-2028"), "2027/2028"), true)

// Dönemsiz işaret yeni dönemde sayılmaz; hiç dönem tanımlı değilse işarete bakılır
assert.equal(isStudentBookReceived(s(true, null), "2027-2028"), false)
assert.equal(isStudentBookReceived(s(true, null), null), true)

assert.deepEqual(bookCounts([eski, s(true, "2027-2028"), s(false, "2027-2028"), s(null, null)], "2027-2028"), { received: 1, notReceived: 3 })
console.log("student-book-payment: tamam")
