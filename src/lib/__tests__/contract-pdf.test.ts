import assert from "node:assert/strict"
import { contractPdfOptions, generateCombinedContractHTML } from "../contract-pdf"

const student = {
  firstName: "Örnek", lastName: "Öğrenci", tcNumber: "10000000146", grade: "10. Sınıf", address: "Rize", birthDate: "2012-03-04",
  motherName: "<b>Ayşe</b>", motherTc: "11111111110", motherPhone: "5", motherAddress: "Rize", motherOccupation: "Öğretmen",
  fatherName: "Mehmet", fatherTc: "22222222220", fatherPhone: "5", fatherAddress: "Rize", fatherOccupation: "Esnaf",
}
const main = { academicYear: "2027-2028", registrationDate: "2026-12-24", studentTuitionFee: "195000", paymentMethod: "Havale", paymentPlan: "Havale" }
const html = generateCombinedContractHTML({ student, contractTypes: ["uniform"], mainContractData: main, otherContractData: { deliveryDate: "2027-08-20" } })
const blocks = html.split('<section class="block">').slice(1)
const signed = blocks.filter((b) => b.includes("Veli İmzası"))

// Velinin imzaladığı her belgede iki velinin de TC'si bulunur ve imza belgeyle aynı bloktadır
assert.equal(signed.length, 5)
for (const b of signed) assert.ok(b.includes("11111111110") && b.includes("22222222220"), b.slice(0, 80))
assert.ok(!html.includes("<b>Ayşe</b>") && html.includes("&lt;b&gt;Ayşe"))
assert.ok(html.includes("24.12.2026") && html.includes("20.08.2027") && html.includes("195.000 TL"))
assert.ok(html.includes("Bu sözleşme 30.06.2027 tarihine kadar geçerlidir."))
const old = generateCombinedContractHTML({ student, contractTypes: [], mainContractData: { ...main, academicYear: "2026-2027" }, otherContractData: {} })
assert.ok(old.includes("Bu sözleşme 30.06.2026 tarihine kadar geçerlidir."))
assert.ok(!html.includes("page-break"))
assert.ok(contractPdfOptions({ firstName: "<i>", lastName: "" }, main).headerTemplate?.includes("&lt;i&gt;"))
console.log("contract-pdf: tüm testler geçti")
