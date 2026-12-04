import { NextRequest, NextResponse } from "next/server"
import { checkActivityAccess } from "@/lib/access-control"
import { listActivityAcademicYears } from "@/lib/activity-academic-year"
import { prisma } from "@/lib/prisma"

/**
 * GET /api/activity-events/academic-years
 * Faaliyet Yönetimi arşiv seçicisi: akademik yıllar (yeniden eskiye), aktif yıl ve yıl başına faaliyet sayısı.
 * activeRange: aktif yılın tarih aralığı (yeni faaliyet formunda yıllık programların varsayılan tarihleri).
 */
export async function GET(request: NextRequest) {
  const { hasAccess } = await checkActivityAccess(request)
  if (!hasAccess) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }
  try {
    const data = await listActivityAcademicYears()
    const range = data.active
      ? await prisma.academicYear.findUnique({
          where: { id: data.active.id },
          select: { startDate: true, endDate: true },
        })
      : null
    const activeRange =
      range?.startDate && range?.endDate
        ? { startDate: range.startDate.toISOString(), endDate: range.endDate.toISOString() }
        : null
    return NextResponse.json({ ...data, activeRange })
  } catch (error) {
    console.error("GET /api/activity-events/academic-years error:", error)
    return NextResponse.json({ error: "Akademik yıllar alınamadı" }, { status: 500 })
  }
}
