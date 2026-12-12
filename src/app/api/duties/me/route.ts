import { NextRequest, NextResponse } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { computeStaffDuties, loadDutyContext } from "@/lib/duties/compute"

export const maxDuration = 60

/** Kendi sorumluluklarım (öğretmen / rehberlik anasayfa kartı, mobil) */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const ctx = await loadDutyContext()
  if (!ctx) return NextResponse.json({ report: null, trackingSince: null })
  const report = await computeStaffDuties(actor.staffId, ctx)
  return NextResponse.json({ report, trackingSince: ctx.startDay })
}
