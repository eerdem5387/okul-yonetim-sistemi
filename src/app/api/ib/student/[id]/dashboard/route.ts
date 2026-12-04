import { requireStaffOrIbViewer } from "@/lib/auth/api-guard"
import { NextRequest, NextResponse } from "next/server"
import { getIbViewerStudentDashboard } from "@/lib/ib-viewer-data"
import { resolveActivityYearScope } from "@/lib/activity-academic-year"

/** Öğrenci bazlı IB Viewer dashboard (onaylı katılımlar). ?academicYearId=<id|all>, yoksa aktif yıl. */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authGuard = await requireStaffOrIbViewer(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const { id: studentId } = await context.params
    const scope = await resolveActivityYearScope(new URL(request.url).searchParams)
    const data = await getIbViewerStudentDashboard(studentId, scope.eventWhere)

    if (!data) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 })
    }

    return NextResponse.json({ ...data, academicYear: scope.academicYear, academicYearScope: scope.mode })
  } catch (error) {
    console.error("IB student dashboard error:", error)
    return NextResponse.json({ error: "Failed to load student dashboard" }, { status: 500 })
  }
}
