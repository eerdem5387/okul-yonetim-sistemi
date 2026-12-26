import assert from "node:assert/strict"
import type { PrismaClient } from "@prisma/client"
import { buildEnrollmentRegistrationGradeBreakdown } from "../enrolled-grade-counts"
import { getRenewalTargetContext, registrationStatusText } from "../student-registration-meta"

const year = (id: string, start: number, extra = {}) => ({
  id, name: `${start}-${start + 1}`, startDate: new Date(`${start}-09-01`), endDate: new Date(`${start + 1}-06-30`),
  isActive: false, isRenewalPeriod: false, parentActiveYearId: null, ...extra,
})
const contract = (studentId: string, academicYear: string) => ({ studentId, contractData: { academicYear } })

/** yeni26: bu yıl yeni kayıt, eski: yıllar önce kayıt, yeni27: gelecek yılın yeni kaydı, yenileyen: bu yıl yeni + yenilemiş */
async function run(period: "2026" | "2027", mode?: "active") {
  const client = {
    academicYear: { findMany: async () => [year("y27", 2027, { isRenewalPeriod: period === "2027" }), year("y26", 2026, { isActive: true, isRenewalPeriod: period === "2026" }), year("y25", 2025)] },
    newRegistration: { findMany: async () => [contract("yeni26", "2026-2027"), contract("yenileyen", "2026-2027"), contract("eski", "2025-2026"), contract("yeni27", "2027-2028"), contract("elle", "2026-2027")] },
    renewal: { findMany: async () => [contract("yenileyen", "2027-2028")] },
    student: { findMany: async () => [{ id: "elle", registrationStatusOverride: "renewed", registrationStatusPeriodLabel: "2027-2028" }] },
  } as unknown as PrismaClient
  const ctx = await getRenewalTargetContext(client, mode)
  const ids = ["yeni26", "yenileyen", "eski", "yeni27", "elle"]
  const row = buildEnrollmentRegistrationGradeBreakdown({ ...ctx, students: ids.map((id) => ({ id, grade: "5. Sınıf" })) })["5. Sınıf"]
  const text = (id: string) => registrationStatusText(ctx.target, id, ctx.renewedStudentIds, ctx.newRegistrationStudentIds, ctx.futureYearOnlyNewRegistrationStudentIds)
  return { ctx, row, text }
}

async function main() {
  const next = await run("2027")
  assert.equal(next.ctx.periodAfterActiveYear, true)
  assert.equal(next.text("yeni26"), "Kaydı yenilenmedi")
  assert.equal(next.text("eski"), "Kaydı yenilenmedi")
  assert.equal(next.text("yenileyen"), "2027-2028 kaydı yenilendi")
  assert.equal(next.text("elle"), "2027-2028 kaydı yenilendi")
  assert.deepEqual([next.row.mevcut, next.row.newRegistration, next.row.renewed, next.row.notRenewed], [4, 0, 2, 2])
  assert.equal(next.row.percent, 50)

  const same = await run("2026")
  assert.equal(same.ctx.periodAfterActiveYear, false)
  assert.equal(same.text("yeni26"), "Yeni Kayıt")
  assert.equal(same.row.newRegistration, 4)

  // Kurucu paneli: dönem 2027 olsa da aktif yıl (2026) sayılır; 2025'in yeni kaydı bu yıl "yeni" değildir
  const active = await run("2027", "active")
  assert.equal(active.ctx.target?.label, "2026-2027")
  assert.deepEqual([active.row.newRegistration, active.row.renewed, active.row.notRenewed], [3, 0, 1])

  // Ön kayıt (öğrencileri listelerden gizleyen bayrak) dönem değişince değişmez
  for (const r of [next, same, active]) assert.deepEqual([...r.ctx.futureYearOnlyNewRegistrationStudentIds], ["yeni27"])
  console.log("registration-status: tamam")
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
