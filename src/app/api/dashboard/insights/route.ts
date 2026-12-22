import { requireStaff } from "@/lib/auth/api-guard"
import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { INCLUDE_PRE_ENROLLMENT, prisma } from "@/lib/prisma"
import { getRenewalTargetContext } from "@/lib/student-registration-meta"
import { gradeLevelLabel, k12GradeWhereClause } from "@/lib/student-grade-level"
import { buildEnrollmentRegistrationGradeBreakdown } from "@/lib/enrolled-grade-counts"

export const dynamic = "force-dynamic"

/**
 * Yönetim dashboard: eksik işler, kısa özetler (sunucu tarafı tek istek).
 */
export async function GET(request: NextRequest) {
  const authGuard = await requireStaff(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const yearRows = await prisma.academicYear.findMany({
      orderBy: [{ startDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    })

    const regCtx = await getRenewalTargetContext(prisma)

    const activeYear = yearRows.find((y) => y.isActive) ?? null
    const now = Date.now()
    const activeByDate =
      activeYear ??
      yearRows.find((y) => {
        if (!y.startDate || !y.endDate) return false
        const s = y.startDate.getTime()
        const e = y.endDate.getTime()
        return now >= s && now <= e
      }) ??
      null

    const [allStudentsForRenewal, k12Students] = await Promise.all([
      prisma.student.findMany({
        where: INCLUDE_PRE_ENROLLMENT,
        select: { id: true, firstName: true, lastName: true, grade: true },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      }),
      prisma.student.findMany({
        where: { AND: [k12GradeWhereClause(), INCLUDE_PRE_ENROLLMENT] },
        select: { id: true, grade: true },
      }),
    ])

    let studentsWithoutRenewalCount = 0
    let studentsWithoutRenewalSample: Array<{
      id: string
      firstName: string
      lastName: string
      grade: string | null
    }> = []

    const renewalTarget = regCtx.target
    if (renewalTarget) {
      // Sınıf kartlarıyla aynı tanım: yenileme ya da bu dönemi kapsayan yeni kaydı olmayanlar
      const pending = allStudentsForRenewal.filter(
        (s) =>
          !regCtx.renewedStudentIds.has(s.id) &&
          !regCtx.newRegistrationStudentIds.has(s.id) &&
          !regCtx.futureYearOnlyNewRegistrationStudentIds.has(s.id)
      )
      studentsWithoutRenewalCount = pending.length
      studentsWithoutRenewalSample = pending.slice(0, 12).map((s) => ({
        id: s.id,
        firstName: s.firstName,
        lastName: s.lastName,
        grade: s.grade,
      }))
    }

    // Kayıtlı (mevcut) = yeni kayıt + yenileyen; notRenewed = kaydı yenilenmeyen
    const gradeBreakdown = buildEnrollmentRegistrationGradeBreakdown({
      students: k12Students,
      renewedStudentIds: regCtx.renewedStudentIds,
      newRegistrationStudentIds: regCtx.newRegistrationStudentIds,
      newRegistrationActiveYearStudentIds: regCtx.newRegistrationActiveYearStudentIds,
      futureYearOnlyNewRegistrationStudentIds:
        regCtx.futureYearOnlyNewRegistrationStudentIds,
      periodAfterActiveYear: regCtx.periodAfterActiveYear,
    })
    let totalStudents = 0
    let notRenewedStudents = 0
    let totalRoster = 0
    for (let g = 5; g <= 12; g++) {
      const row = gradeBreakdown[gradeLevelLabel(g)]
      totalStudents += row?.mevcut ?? 0
      notRenewedStudents += row?.notRenewed ?? 0
      totalRoster += row ? row.newRegistration + row.renewed + row.notRenewed : 0
    }

    const [newRegCount, renewalCount, classCount] = await Promise.all([
      prisma.newRegistration.count(),
      prisma.renewal.count(),
      prisma.class.count(),
    ])

    return NextResponse.json({
      activeAcademicYear: activeByDate
        ? { id: activeByDate.id, name: activeByDate.name }
        : null,
      renewalTargetYear: renewalTarget
        ? {
            id: renewalTarget.id,
            name: renewalTarget.name,
            label: renewalTarget.label,
          }
        : null,
      counts: {
        students: totalStudents,
        notRenewed: notRenewedStudents,
        totalRoster,
        newRegistrations: newRegCount,
        renewals: renewalCount,
        classes: classCount,
      },
      studentsWithoutRenewalForTargetYear: {
        total: studentsWithoutRenewalCount,
        sample: studentsWithoutRenewalSample,
      },
    })
  } catch (e) {
    console.error("GET /api/dashboard/insights", e)
    return NextResponse.json({ error: "Özet yüklenemedi" }, { status: 500 })
  }
}
