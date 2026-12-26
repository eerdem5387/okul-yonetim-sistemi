import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { INCLUDE_PRE_ENROLLMENT, prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { canViewFinance } from "@/lib/finance/access"
import { fetchMuhasebeFinanceSummary } from "@/lib/finance/muhasebe-sync"
import { BOOK_FIELDS_SELECT, bookCounts } from "@/lib/student-book-payment"
import { getRenewalTargetContext } from "@/lib/student-registration-meta"
import { buildEnrollmentRegistrationGradeBreakdown } from "@/lib/enrolled-grade-counts"
import { k12GradeWhereClause, parseStudentGradeLevel } from "@/lib/student-grade-level"
import {
  contractYearLabelFromAcademicYear,
  resolveActiveAndNextAcademicYear,
} from "@/lib/academic-year-ui"

export const dynamic = "force-dynamic"

function monthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz." }, { status: 401 })
  if (!(await canViewFinance(actor.staffId, actor.department))) {
    return NextResponse.json({ error: "Finans görüntüleme yetkiniz yok." }, { status: 403 })
  }

  const requestedMonth = request.nextUrl.searchParams.get("month")
  const ledgerMonth =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) ? requestedMonth : monthKey()

  const activeYear = await prisma.academicYear.findFirst({
    where: { isActive: true, parentActiveYearId: null },
    select: { id: true, name: true },
  })

  // Panel başlıktaki aktif yılı gösterir; yenileme dönemi sonraki yıla geçse de sayılar bu yıla aittir.
  const [ctx, periodCtx, students, yearRows] = await Promise.all([
    getRenewalTargetContext(prisma, "active"),
    getRenewalTargetContext(prisma),
    prisma.student.findMany({
      where: { AND: [k12GradeWhereClause(), INCLUDE_PRE_ENROLLMENT] },
      select: { id: true, grade: true, ...BOOK_FIELDS_SELECT },
    }),
    prisma.academicYear.findMany({
      where: { parentActiveYearId: null },
      select: {
        id: true,
        name: true,
        startDate: true,
        endDate: true,
        isActive: true,
        parentActiveYearId: true,
      },
    }),
  ])
  const breakdown = buildEnrollmentRegistrationGradeBreakdown({
    students,
    renewedStudentIds: ctx.renewedStudentIds,
    newRegistrationStudentIds: ctx.newRegistrationStudentIds,
    newRegistrationActiveYearStudentIds: ctx.newRegistrationActiveYearStudentIds,
    futureYearOnlyNewRegistrationStudentIds: ctx.futureYearOnlyNewRegistrationStudentIds,
    periodAfterActiveYear: ctx.periodAfterActiveYear,
  })
  let newRegistrationCount = 0
  let renewalCount = 0
  for (const row of Object.values(breakdown)) {
    newRegistrationCount += row.newRegistration
    renewalCount += row.renewed
  }
  // Kayıt yenileme sayısıyla aynı öğrenciler (bkz. buildEnrollmentRegistrationGradeBreakdown)
  const renewalBooks = bookCounts(
    students.filter(
      (s) =>
        ctx.renewedStudentIds.has(s.id) &&
        !ctx.newRegistrationStudentIds.has(s.id) &&
        !ctx.newRegistrationActiveYearStudentIds.has(s.id) &&
        !ctx.futureYearOnlyNewRegistrationStudentIds.has(s.id) &&
        parseStudentGradeLevel(s.grade) != null
    ),
    ctx.target?.label ?? null
  )

  const { next: nextAcademicYear } = resolveActiveAndNextAcademicYear(
    yearRows.map((r) => ({
      id: r.id,
      name: r.name,
      startDate: r.startDate?.toISOString() ?? null,
      endDate: r.endDate?.toISOString() ?? null,
      isActive: r.isActive,
      parentActiveYearId: r.parentActiveYearId,
    })),
  )
  const preEnrollmentNextYear = periodCtx.futureYearOnlyNewRegistrationStudentIds.size
  const preEnrollmentTargetYear = nextAcademicYear
    ? {
        id: nextAcademicYear.id,
        name: nextAcademicYear.name,
        label: contractYearLabelFromAcademicYear(nextAcademicYear),
      }
    : null

  const [live, nextLive] = await Promise.all([
    fetchMuhasebeFinanceSummary(ledgerMonth, undefined, activeYear?.name),
    nextAcademicYear ? fetchMuhasebeFinanceSummary(ledgerMonth, undefined, nextAcademicYear.name) : null,
  ])

  let finance = live?.founder ?? null
  if (finance?.rows?.length) {
    const cashIds = finance.rows
      .map((row) => row.id)
      .filter((id) => id && !id.startsWith("plan:"))
    if (cashIds.length) {
      const localEntries = await prisma.financeCashbookEntry.findMany({
        where: { id: { in: cashIds } },
        select: {
          id: true,
          expenseTitle: true,
          payeeIdentityNo: true,
          invoiceNo: true,
          notes: true,
          bankName: true,
          checkInstallments: true,
          incomeCategory: true,
          payerFirstName: true,
          payerLastName: true,
          payerIdentityNo: true,
        },
      })
      const byId = new Map(localEntries.map((entry) => [entry.id, entry]))
      finance = {
        ...finance,
        rows: finance.rows.map((row) => {
          const local = byId.get(row.id)
          if (!local) return row
          return {
            ...row,
            expenseTitle: row.expenseTitle ?? local.expenseTitle,
            payeeIdentityNo: row.payeeIdentityNo ?? local.payeeIdentityNo,
            invoiceNo: row.invoiceNo ?? local.invoiceNo,
            notes: row.notes ?? local.notes,
            bankName: row.bankName ?? local.bankName,
            checkInstallments: row.checkInstallments ?? local.checkInstallments,
            incomeCategory: row.incomeCategory ?? local.incomeCategory,
            payerFirstName: row.payerFirstName ?? local.payerFirstName,
            payerLastName: row.payerLastName ?? local.payerLastName,
            payerIdentityNo: row.payerIdentityNo ?? local.payerIdentityNo,
          }
        }),
      }
    }
  }

  return NextResponse.json({
    academicYear: activeYear,
    registrations: {
      total: newRegistrationCount + renewalCount,
      newRegistrations: newRegistrationCount,
      renewals: renewalCount,
      /** Kaydını yenileyenlerden kitap alan / almayan */
      renewalBooks,
      /** Bir sonraki yıl için kayıtlı; henüz eğitim-öğretime başlamamış (mevcut öğrenci sayılmaz) */
      preEnrollmentNextYear,
      preEnrollmentTargetYear,
    },
    finance,
    /** Sonraki yılın sözleşmelerinden beklenen ve tahsil edilen */
    nextYearFinance: nextLive?.founder
      ? { expectedIncome: nextLive.founder.expectedIncome, collectedTotal: nextLive.founder.collectedTotal }
      : null,
    /** Seçilen ayla biten son 6 ay */
    trend: live?.series ?? [],
    financeAvailable: Boolean(finance),
  })
}
