import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { deleteAttachmentsOf } from "@/lib/comms/attachments"
import { decidableRequestsWhere } from "@/lib/comms/access"
import { answeredMessage } from "@/lib/comms/requests"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

/** Onayla / Reddet'e basılınca: talep hâlâ yanıt bekliyor mu? `answered` doluysa başkası yanıtlamıştır */
export async function GET(request: NextRequest, context: Ctx) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })

  const { id } = await context.params
  const decidable = decidableRequestsWhere(actor.department)
  const row = await prisma.staffCommsRequest.findFirst({
    where: { id, OR: [{ requesterStaffId: actor.staffId }, ...(decidable ? [decidable] : [])] },
    select: {
      status: true,
      decidedByStaff: { select: { firstName: true, lastName: true } },
    },
  })
  if (!row) {
    return NextResponse.json({ error: "Talep bulunamadı" }, { status: 404 })
  }
  return NextResponse.json({ status: row.status, answered: answeredMessage(row) })
}

export async function DELETE(_request: NextRequest, context: Ctx) {
  const actor = await resolveStaffActor(_request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  // Müdür kendi talebini silemez: yanıtlanan talep kayıtta kalmalı
  const decidable = decidableRequestsWhere(actor.department)
  if (!decidable) {
    return NextResponse.json({ error: "Silme yetkiniz yok" }, { status: 403 })
  }

  const { id } = await context.params
  const row = await prisma.staffCommsRequest.findFirst({ where: { id, ...decidable }, select: { id: true } })
  if (!row) return NextResponse.json({ error: "Talep bulunamadı" }, { status: 404 })

  await prisma.staffCommsRequest.delete({ where: { id } })
  await deleteAttachmentsOf("request", [id])
  return NextResponse.json({ ok: true })
}
