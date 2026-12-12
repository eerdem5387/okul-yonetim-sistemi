import { NextRequest, NextResponse } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { canViewStaffDuties } from "@/lib/duties/access"
import { loadStaffOverview } from "@/lib/duties/overview"

export const maxDuration = 60

/** Öğretmen / rehberlik panosu: sorumluluklar, geçmiş, sınıflar, ödev, yoklama, görüşler */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!(await canViewStaffDuties(actor, id))) return NextResponse.json({ error: "Bu personelin panosunu görme yetkiniz yok" }, { status: 403 })
  const data = await loadStaffOverview(id)
  if (!data) return NextResponse.json({ error: "Personel bulunamadı" }, { status: 404 })
  return NextResponse.json(data)
}
