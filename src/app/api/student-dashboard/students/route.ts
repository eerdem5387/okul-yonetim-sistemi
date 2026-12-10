import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireStudentDashboardStaff } from "@/lib/auth/api-guard"
import { buildStudentSearchWhere } from "@/lib/turkish-search"

/**
 * GET /api/student-dashboard/students?q=&classId=
 * Öğrenci Panosu seçicisi için hafif liste: yalnızca ad, düzey ve şube (TC ve veli bilgisi dönmez).
 * Okuldaki öğrenciler (ayrılan / ön kayıt hariç — lib/prisma varsayılanı).
 */
export async function GET(request: NextRequest) {
  const auth = await requireStudentDashboardStaff(request)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const q = (searchParams.get("q") ?? "").trim()
  const classId = searchParams.get("classId") || null
  const ids = searchParams.get("ids")?.split(",").filter(Boolean).slice(0, 20) ?? []

  const where: Prisma.StudentWhereInput[] = []
  if (ids.length) where.push({ id: { in: ids } })
  if (q) {
    const search = buildStudentSearchWhere(q)
    if (search) where.push(search as Prisma.StudentWhereInput)
  }
  if (classId) where.push({ classAssignments: { some: { classId } } })
  if (!ids.length && !q && !classId) return NextResponse.json({ students: [] })

  const students = await prisma.student.findMany({
    where: { AND: where },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      grade: true,
      classAssignments: {
        select: { class: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    take: classId && !q ? 200 : 20,
  })

  return NextResponse.json({
    students: students.map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
      grade: s.grade,
      className: s.classAssignments[0]?.class.name ?? null,
    })),
  })
}
