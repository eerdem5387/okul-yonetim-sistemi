import { requireStaffOrIbViewer } from "@/lib/auth/api-guard"
import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { listActivityAcademicYears } from "@/lib/activity-academic-year"

/** IB Viewer yıl seçicisi: akademik yıllar (yeniden eskiye) ve aktif yıl. */
export async function GET(request: NextRequest) {
  const authGuard = await requireStaffOrIbViewer(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const { active, years } = await listActivityAcademicYears()
    return NextResponse.json({
      active,
      years: years.map(({ id, name, isActive, eventCount }) => ({ id, name, isActive, eventCount })),
    })
  } catch (error) {
    console.error("IB academic years error:", error)
    return NextResponse.json({ error: "Failed to load academic years" }, { status: 500 })
  }
}
