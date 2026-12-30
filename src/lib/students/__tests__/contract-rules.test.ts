import assert from "node:assert/strict"
import { applyFeeLockOnCreate, applyFeeLockOnUpdate, withStoredFees } from "../../contract-fee-lock"
import { planAfterMethodChange, plansForMethod } from "../../payment-method"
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
// Vefat eden velinin bilgileri istenmez; onun yerine yazılmış TC diğer veliyi de engellemez
assert.equal(missingParentInfo({ motherDeceased: true }).length, 5)
assert.equal(missingParentInfo({ motherDeceased: true, fatherDeceased: true }).length, 0)
assert.equal(miss({ motherDeceased: true, motherName: "", motherTc: "", motherPhone: "", motherOccupation: "", motherAddress: "" }), "")
assert.equal(miss({ motherDeceased: true, motherTc: full.fatherTc }), "")
assert.equal(miss({ fatherDeceased: true, fatherTc: "", motherPhone: "" }), "motherPhone")
assert.equal(normalizeParentPhone("90 532 111 22 33"), "5321112233")

// --- tutar okuma
assert.deepEqual(["425000", "425.000", "425000.50", "425.000,50", "0", "", "x", "425.5"].map(feeToNumber), [425000, 425000, 425000.5, 425000.5, 0, null, null, 425.5])
assert.deepEqual(["425.000", "0", "", "abc", "425000 TL"].map(normalizeTuitionFee), ["425000", "0", null, undefined, "425000"])

// --- kilit: yeni sözleşme
const fees = { feeMeb: "500000", feeTransfer: "400000", feeCreditCard: "430000" }
const status = (r: { ok: boolean; status?: number }) => (r.ok ? 200 : r.status)
const create = (data: object, student = fees as Parameters<typeof applyFeeLockOnCreate>[1], boss = false) =>
  applyFeeLockOnCreate(data as Record<string, unknown>, student, boss)

const havale = create({ paymentMethod: "Havale", announcedTuitionFee: "500.000", studentTuitionFee: "400000", studentTotal: "1", announcedTotal: "", studentCourseFee: "1", paymentPlan: "X" })
assert.ok(havale.ok)
assert.deepEqual(
  ["paymentMethod", "announcedTuitionFee", "studentTuitionFee", "studentCourseFee", "studentTotal", "announcedTotal", "paymentPlan"].map((k) => havale.data[k]),
  ["Havale", "500000", "400000", "50000", "474000", "", "X"]
)
const kart = create({ paymentMethod: "Kredi Kartı" })
assert.ok(kart.ok && kart.data.studentTuitionFee === "430000")
// Kredi kartı seçip havale tutarını göndermek kabul edilmez
assert.equal(status(create({ paymentMethod: "Kredi Kartı", studentTuitionFee: "400000" })), 403)
assert.equal(status(create({ paymentMethod: "Havale", announcedTuitionFee: "1" })), 403)
assert.equal(status(create({ studentTuitionFee: "400000" })), 400)
assert.equal(status(create({ paymentMethod: "Nakit" })), 400)
assert.equal(status(create({ paymentMethod: "Havale" }, { ...fees, feeMeb: null })), 400)
assert.equal(status(create({ paymentMethod: "Havale" }, { ...fees, feeTransfer: null })), 400)
assert.equal(status(create({ paymentMethod: "Kredi Kartı" }, { ...fees, feeTransfer: null })), 200)
const boss = create({ announcedTuitionFee: "600.000", studentTuitionFee: "1", paymentMethod: "Nakit" }, fees, true)
assert.ok(boss.ok && boss.data.announcedTuitionFee === "600000" && !("paymentMethod" in boss.data))

// --- kilit: düzenleme ve PDF
const stored = { paymentMethod: "Havale", announcedTuitionFee: "500000", studentTuitionFee: "390000", studentTotal: "393000", studentClothingFee: "3000" }
const update = (data: object, open = true, old: Record<string, unknown> = stored) => applyFeeLockOnUpdate(old, data as Record<string, unknown>, false, fees, open)
assert.equal(status(update({ studentTuitionFee: "1" })), 403)
const same = update({ ...stored, studentTotal: "1", studentClothingFee: "4000", announcedCourseFee: "9", schoolLicenseNo: "5" })
assert.ok(same.ok)
assert.deepEqual(same.data, { ...stored, schoolLicenseNo: "5" })
const switched = update({ ...stored, paymentMethod: "Kredi Kartı", studentTuitionFee: "430000" })
assert.ok(switched.ok)
assert.deepEqual(switched.data, { ...stored, paymentMethod: "Kredi Kartı", studentTuitionFee: "430000", studentTotal: "433000" })
assert.equal(status(update({ ...stored, paymentMethod: "Kredi Kartı" }, false)), 403)
assert.equal(status(update({ ...stored, paymentMethod: "Kredi Kartı", studentTuitionFee: "2" })), 403)
// Ödeme şekli olmayan eski sözleşme aynen kalır
const old = { announcedTuitionFee: "200000", studentTuitionFee: "150000" }
const kept = update({ ...old, contractNo: "3" }, false, old)
assert.ok(kept.ok)
assert.deepEqual(kept.data, { ...old, contractNo: "3" })
assert.deepEqual(withStoredFees(old, { studentTuitionFee: "1", installments: [1], contractNo: "7" }), { ...old, contractNo: "7" })

// --- ödeme şekli ve plan
assert.deepEqual(plansForMethod(PAYMENT_PLANS, "Havale"), ["İŞBANKASI OTS 3 TAKSİT", "VAKIFBANK OTS 3 TAKSİT", "AKBANK OTS 3 TAKSİT", "ZİRAAT OTS 4 TAKSİT"])
assert.equal(plansForMethod(PAYMENT_PLANS, "Kredi Kartı").length, 10)
assert.equal(planAfterMethodChange(PAYMENT_PLANS[0], "Havale"), "")
assert.equal(planAfterMethodChange("Havale", "Kredi Kartı"), "")
assert.equal(planAfterMethodChange(PAYMENT_PLANS[0], "Kredi Kartı"), PAYMENT_PLANS[0])

// --- ödeme planları
assert.deepEqual(PAYMENT_PLANS.slice(0, 2), ["Ziraat Bank Kredi Kartı 10 Taksit", "İşbank Kredi Kartı 2+4 Taksit"])
assert.equal(paymentPlansIncluding("ZİRAATBANK KREDİ KARTI 2+8 TAKSİT").at(-1), "ZİRAATBANK KREDİ KARTI 2+8 TAKSİT")
assert.equal(paymentPlansIncluding(PAYMENT_PLANS[3]).length, 10)
console.log("contract-rules: tüm testler geçti")
