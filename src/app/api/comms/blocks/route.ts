import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveCommsActor } from "@/lib/comms/identity"
import { resolveGroupAccess } from "@/lib/comms/groups"
import { actorKey, blockedKeys, namesOf } from "@/lib/comms/moderation"

export const dynamic = "force-dynamic"

/** Engellediğim kişiler */
export async function GET(request: NextRequest) {
  const actor = await resolveCommsActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const keys = await blockedKeys(actorKey(actor))
  const names = await namesOf(keys)
  return NextResponse.json({ blocks: keys.map((key) => ({ key, name: names.get(key) ?? "Silinmiş kullanıcı" })) })
}

/** Bir mesajın göndericisini engelle */
export async function POST(request: NextRequest) {
  const actor = await resolveCommsActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const body = await request.json().catch(() => null)
  const messageId = typeof body?.messageId === "string" ? body.messageId : ""
  const msg = messageId ? await prisma.classGroupMessage.findUnique({ where: { id: messageId } }) : null
  if (!msg || !(await resolveGroupAccess(msg.classGroupId, actor))) {
    return NextResponse.json({ error: "Mesaj bulunamadı" }, { status: 404 })
  }
  const blockedKey = msg.senderStaffId
    ? `staff:${msg.senderStaffId}`
    : msg.senderParentId
      ? `parent:${msg.senderParentId}`
      : null
  const blockerKey = actorKey(actor)
  if (!blockedKey || blockedKey === blockerKey) {
    return NextResponse.json({ error: "Bu kişi engellenemez" }, { status: 400 })
  }
  await prisma.commsBlock.upsert({
    where: { blockerKey_blockedKey: { blockerKey, blockedKey } },
    create: { blockerKey, blockedKey },
    update: {},
  })
  return NextResponse.json({ ok: true }, { status: 201 })
}

/** Engeli kaldır */
export async function DELETE(request: NextRequest) {
  const actor = await resolveCommsActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const key = request.nextUrl.searchParams.get("key") ?? ""
  await prisma.commsBlock.deleteMany({ where: { blockerKey: actorKey(actor), blockedKey: key } })
  return NextResponse.json({ ok: true })
}
