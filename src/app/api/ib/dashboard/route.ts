import { requireStaffOrIbViewer } from "@/lib/auth/api-guard"
import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { getIbViewerDashboardStats } from "@/lib/ib-viewer-data"
import { resolveActivityYearScope } from "@/lib/activity-academic-year"

/**
 * IB Viewer dashboard: onaylı faaliyet ve katılımlar.
 * ?academicYearId=<id|all> — yoksa aktif akademik yıl (personel paneliyle aynı kural).
 */
export async function GET(request: NextRequest) {
  const authGuard = await requireStaffOrIbViewer(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const scope = await resolveActivityYearScope(new URL(request.url).searchParams)
    const data = await getIbViewerDashboardStats(scope.eventWhere)
    return NextResponse.json({ ...data, academicYear: scope.academicYear, academicYearScope: scope.mode })
  } catch (error) {
    console.error("IB dashboard error:", error)
    return NextResponse.json({ error: "Failed to load dashboard" }, { status: 500 })
  }
}
