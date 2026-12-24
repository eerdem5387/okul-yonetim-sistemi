import assert from "node:assert/strict"
import { applyFeeLockOnCreate, applyFeeLockOnUpdate, withStoredFees } from "../../contract-fee-lock"
import { PAYMENT_PLANS, paymentPlansIncluding } from "../../payment-plans"
import { feeToNumber, normalizeTuitionFee } from "../fee-quote"
import { missingParentInfo, normalizeParentPhone } from "../parent-info"

// --- veli bilgileri
const full = {
  tcNumber: "10000000146",
  motherName: "Ayşe Yılmaz", motherTc: "12345678901", motherPhone: "5321112233", motherOccupation: "Ev hanımı", motherAddress: "Rize Merkez",
  fatherName: "Ali Yılmaz", fatherTc: "12345678902", fatherPhone: "05321112234", fatherOccupation: "Esnaf", fatherAddress: "Rize Merkez",
}
const miss = (x: object) => missingParentInfo({ ...full, ...x }).map((m) => m.key).join()
assert.equal(miss({}), "")
assert.equal(miss({ fatherPhone: "+90 532 111 22 34" }), "")
for (const filler of ["", " ", "A", ".", "-", "Bilgi yok", "BİLGİ YOK", null]) assert.equal(miss({ motherName: filler }), "motherName", String(filler))
for (const tc of ["", "1234", "11111111111", "01234567890", "10000000146", "1234567890a"]) assert.equal(miss({ motherTc: tc }), "motherTc", tc)
assert.equal(miss({ fatherTc: full.motherTc }), "fatherTc")
for (const tel of ["", "532", "5555555555", "0000000000"]) assert.equal(miss({ motherPhone: tel }), "motherPhone", tel)
assert.equal(missingParentInfo({}).length, 10)
assert.equal(normalizeParentPhone("90 532 111 22 33"), "5321112233")

// --- tutar okuma
assert.deepEqual(["425000", "425.000", "425000.50", "425.000,50", "0", "", "x", "425.5"].map(feeToNumber), [425000, 425000, 425000.5, 425000.5, 0, null, null, 425.5])
assert.deepEqual(["425.000", "0", "", "abc", "425000 TL"].map(normalizeTuitionFee), ["425000", "0", null, undefined, "425000"])

// --- kilit: yeni sözleşme
const profile = { announcedTuitionFee: "500000", studentTuitionFee: "400000" }
const ok = applyFeeLockOnCreate({ announcedTuitionFee: "500.000", studentTuitionFee: "400000", studentTotal: "1", announcedTotal: "", studentCourseFee: "1", paymentPlan: "X" }, profile, false)
assert.ok(ok.ok)
assert.deepEqual(
  [ok.data.announcedTuitionFee, ok.data.studentTuitionFee, ok.data.studentCourseFee, ok.data.studentTotal, ok.data.announcedTotal, ok.data.paymentPlan],
  ["500000", "400000", "50000", "474000", "", "X"]
)
const status = (r: { ok: boolean; status?: number }) => (r.ok ? 200 : r.status)
assert.equal(status(applyFeeLockOnCreate({ studentTuitionFee: "1" }, profile, false)), 403)
assert.equal(status(applyFeeLockOnCreate({ studentTuitionFee: "400000" }, { announcedTuitionFee: null, studentTuitionFee: "400000" }, false)), 400)
const boss = applyFeeLockOnCreate({ announcedTuitionFee: "600.000", studentTuitionFee: "1" }, profile, true)
assert.ok(boss.ok && boss.data.announcedTuitionFee === "600000")

// --- kilit: düzenleme ve PDF
const stored = { announcedTuitionFee: "500000", studentTuitionFee: "400000", studentTotal: "470000", studentClothingFee: "3000" }
assert.equal(status(applyFeeLockOnUpdate(stored, { studentTuitionFee: "1" }, false)), 403)
const upd = applyFeeLockOnUpdate(stored, { ...stored, studentTotal: "1", studentClothingFee: "4000", announcedCourseFee: "9", schoolLicenseNo: "5" }, false)
assert.ok(upd.ok)
assert.deepEqual(upd.data, { ...stored, schoolLicenseNo: "5" })
assert.deepEqual(withStoredFees(stored, { studentTuitionFee: "1", installments: [1], contractNo: "7" }), { ...stored, contractNo: "7" })

// --- ödeme planları
assert.deepEqual(PAYMENT_PLANS.slice(0, 2), ["Ziraat Bank Kredi Kartı 10 Taksit", "İşbank Kredi Kartı 2+4 Taksit"])
assert.equal(paymentPlansIncluding("ZİRAATBANK KREDİ KARTI 2+8 TAKSİT").at(-1), "ZİRAATBANK KREDİ KARTI 2+8 TAKSİT")
assert.equal(paymentPlansIncluding(PAYMENT_PLANS[3]).length, 10)
console.log("contract-rules: tüm testler geçti")
