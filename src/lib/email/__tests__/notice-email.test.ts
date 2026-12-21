import assert from "node:assert/strict"
import { buildNoticeEmail } from "../notice-email"
import { isValidEmail } from "../index"
import { attachmentProblem, attachmentTotalProblem } from "@/lib/comms/attachment-rules"
import { buildOfficialNoticePdfHtml } from "@/lib/comms/notice-pdf"

const m = buildNoticeEmail({
  noticeId: "ck123",
  type: "IHTAR",
  subject: "Geç <kalma>",
  body: "Birinci satır\nİkinci & satır",
  createdAt: new Date("2026-12-12T07:30:00Z"),
  senderName: "Ali Veli",
  senderTitle: "Müdür",
  recipientName: "Ayşe Yılmaz",
})
assert.equal(m.subject, "[İhtar] Geç <kalma>")
assert.ok(m.html.includes("Geç &lt;kalma&gt;"))
assert.ok(m.html.includes("Birinci satır<br>İkinci &amp; satır"))
assert.ok(!m.html.includes("<kalma>"))
assert.ok(m.text.includes("Kayıt no: ck123"))
assert.ok(m.text.includes("12.12.2026 10:30"))
assert.ok(isValidEmail("a@leventokullari.com"))
assert.ok(!isValidEmail("a@b"))
assert.ok(!isValidEmail(""))
assert.ok(m.html.includes("Sayın Ayşe Yılmaz,"))
const g = buildNoticeEmail({ noticeId: "x", type: "TALIMAT", subject: "S", body: "Sayın Ayşe Yılmaz,\nMetin", createdAt: new Date(), senderName: "A", senderTitle: "", recipientName: "Ayşe Yılmaz" })
assert.equal(g.html.split("Sayın Ayşe Yılmaz,").length - 1, 1)
assert.equal(g.text.split("Sayın Ayşe Yılmaz,").length - 1, 1)
assert.ok(m.text.includes("Gönderen: Müdür"))
assert.ok(!m.text.includes("Ali Veli") && !m.html.includes("Ali Veli"))
assert.ok(g.text.includes("Gönderen: Okul Yönetimi"))
const withFiles = buildNoticeEmail({ noticeId: "x", type: "TALIMAT", subject: "S", body: "B", createdAt: new Date(), senderName: "A", senderTitle: "", recipientName: "C", attachmentNames: ["a<b>.pdf", "Liste.xlsx"] })
assert.ok(withFiles.text.includes("Ekler (2): a<b>.pdf, Liste.xlsx"))
assert.ok(withFiles.html.includes("a&lt;b&gt;.pdf, Liste.xlsx"))
assert.ok(!m.text.includes("Ekler") && !m.html.includes("Ekler"))
const pdf = { type: "IHTAR" as const, subject: "S", body: "B", createdAt: new Date(), senderName: "A", senderTitle: "", recipientName: "C" }
assert.ok(buildOfficialNoticePdfHtml({ ...pdf, attachmentNames: ["Liste.xlsx"] }).includes("Liste.xlsx"))
assert.ok(!buildOfficialNoticePdfHtml(pdf).includes("Ekler"))
const MB = 1024 * 1024
assert.equal(attachmentProblem("Çizelge.PDF", 4 * MB), null)
assert.ok(attachmentProblem("a.pdf", 4 * MB + 1))
assert.ok(attachmentProblem("a.exe", 10))
assert.equal(attachmentTotalProblem([{ size: 4 * MB }], 4 * MB), null)
assert.ok(attachmentTotalProblem([{ size: 4 * MB }, { size: MB }], 4 * MB))
assert.ok(attachmentTotalProblem(Array(5).fill({ size: 1 }), 1))
console.log("notice email: ok")
