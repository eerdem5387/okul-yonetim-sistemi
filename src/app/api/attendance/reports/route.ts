import { NextRequest, NextResponse } from "next/server"
import { resolveActorWithPermission } from "@/lib/permissions"
import { buildAttendanceReport } from "@/lib/attendance/reports"
import { parseReportParams } from "./params"

export const dynamic = "force-dynamic"

/**
 * GET /api/attendance/reports?dateFrom=&dateTo=&kind=ETUT|STUDY_GROUP|CLUB|CLASS|ALL&teacherId=
 * "Yoklamalar" takip sayfası — yalnızca attendance_reports.view yetkisi olanlar.
 */
export async function GET(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "attendance_reports", "view")
  if (!actor) {
    return NextResponse.json({ error: "Bu sayfayı görüntüleme yetkiniz yok" }, { status: 403 })
  }

  const parsed = parseReportParams(request)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

  try {
    const report = await buildAttendanceReport(parsed.params)
    return NextResponse.json(report)
  } catch (error) {
    console.error("Error building attendance report:", error)
    return NextResponse.json({ error: "Yoklama raporu hazırlanamadı" }, { status: 500 })
  }
}
