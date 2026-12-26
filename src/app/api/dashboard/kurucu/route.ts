import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { isSuperAdmin } from "@/lib/permissions"
import { buildFounderOverview } from "@/lib/founder/overview"

export const dynamic = "force-dynamic"

/** Kurucu paneli: iki yılın kayıtları, iç haberleşme ve okul geneli. Tutarlar /api/finans/kurucu'dan gelir. */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz." }, { status: 401 })
  if (actor.department !== "KURUCU" && !isSuperAdmin(actor.department, actor.staffId)) {
    return NextResponse.json({ error: "Bu özeti yalnızca kurucu görebilir." }, { status: 403 })
  }
  try {
    return NextResponse.json(await buildFounderOverview(actor))
  } catch (error) {
    console.error("GET /api/dashboard/kurucu", error)
    return NextResponse.json({ error: "Panel özeti yüklenemedi." }, { status: 500 })
  }
}
