import { NextRequest, NextResponse } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { gozetmenSorumlulugu } from "@/lib/derslik/bursluluk"
import { computeStaffDuties, loadDutyContext } from "@/lib/duties/compute"
import { todayKey } from "@/lib/neredeyiz/calendar"

export const maxDuration = 60

/** Kendi sorumluluklarım (öğretmen / rehberlik anasayfa kartı, mobil) */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const [ctx, gozetmenlik] = await Promise.all([
    loadDutyContext(),
    gozetmenSorumlulugu(actor.staffId, todayKey(new Date())),
  ])
  let report = ctx ? await computeStaffDuties(actor.staffId, ctx) : null
  if (gozetmenlik) {
    const { staffId: id, firstName, lastName, department } = actor
    report ??= { staff: { id, firstName, lastName, department }, roles: { teacher: false, counselor: false }, results: [] }
    report = { ...report, results: [gozetmenlik, ...report.results] }
  }
  return NextResponse.json({ report, trackingSince: ctx?.startDay ?? null })
}
