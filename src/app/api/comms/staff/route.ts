import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { prisma } from "@/lib/prisma"
import { PERSON_SELECT, senderValues } from "@/lib/comms/personalize"
import { listOfficialNoticeRecipients } from "@/lib/comms/access"

export const dynamic = "force-dynamic"

/** Resmi ileti alıcı adayları (gönderenin kendisi ve üstü hariç tüm personel) */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })

  const staff = await listOfficialNoticeRecipients(actor)
  // Önizlemede gönderen alanları da gerçek değerleriyle görünsün
  const me = await prisma.staff.findUnique({ where: { id: actor.staffId }, select: PERSON_SELECT })
  return NextResponse.json({ staff, sender: me ? senderValues(me, new Date()) : {} })
}
