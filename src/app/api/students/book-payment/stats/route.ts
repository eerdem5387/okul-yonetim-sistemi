import { NextRequest, NextResponse } from "next/server"
import { requireStaff } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { getBookPeriodLabel } from "@/lib/academic-year-contract-server"
import { getRenewalTargetContext } from "@/lib/student-registration-meta"
import {
  gradeLevelLabel,
  k12GradeWhereClause,
  parseStudentGradeLevel,
} from "@/lib/student-grade-level"
import { isStudentBookReceived } from "@/lib/student-book-payment"

export const dynamic = "force-dynamic"

/** Sınıf bazında kitap durumu özeti (5–12): Aldı / Almadı. */
export async function GET(request: NextRequest) {
  const auth = await requireStaff(request)
  if (!auth.ok) return auth.response
  try {
    const periodLabel = await getBookPeriodLabel()
    const whereConditions: Array<Record<string, unknown>> = [k12GradeWhereClause()]

    const regCtx = await getRenewalTargetContext(prisma)
    if (regCtx.futureYearOnlyNewRegistrationStudentIds.size > 0) {
      whereConditions.push({
        NOT: { id: { in: [...regCtx.futureYearOnlyNewRegistrationStudentIds] } },
      })
    }

    const students = await prisma.student.findMany({
      where: { AND: whereConditions },
      select: { grade: true, bookPaymentPaid: true, bookPaymentPeriodLabel: true },
    })

    const byGrade: Record<number, { received: number; notReceived: number }> = {}
    for (let g = 5; g <= 12; g++) {
      byGrade[g] = { received: 0, notReceived: 0 }
    }

    for (const s of students) {
      const level = parseStudentGradeLevel(s.grade)
      if (level == null || level < 5 || level > 12) continue
      if (isStudentBookReceived(s, periodLabel)) byGrade[level].received++
      else byGrade[level].notReceived++
    }

    const grades = []
    let totalsReceived = 0
    let totalsNotReceived = 0

    for (let g = 5; g <= 12; g++) {
      const row = byGrade[g]
      const total = row.received + row.notReceived
      totalsReceived += row.received
      totalsNotReceived += row.notReceived
      grades.push({
        grade: g,
        label: gradeLevelLabel(g),
        received: row.received,
        notReceived: row.notReceived,
        total,
      })
    }

    return NextResponse.json({
      periodLabel,
      grades,
      totals: {
        received: totalsReceived,
        notReceived: totalsNotReceived,
        total: totalsReceived + totalsNotReceived,
      },
    })
  } catch (e) {
    console.error("GET /api/students/book-payment/stats", e)
    return NextResponse.json({ error: "Kitap özeti yüklenemedi" }, { status: 500 })
  }
}
