import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { isCommsManager, visibleNoticesWhere } from "@/lib/comms/access"
import { attachmentsByOwner } from "@/lib/comms/attachments"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ staffId: string }> }
const PAGE = 50

/** Yönetim: bir kişiye gönderilen tüm iletiler, gönderim ve okuma zamanlarıyla (geri çekilenler dahil) */
export async function GET(request: NextRequest, context: Ctx) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!isCommsManager(actor.department)) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const { staffId } = await context.params
  const cursor = request.nextUrl.searchParams.get("cursor")

  const person = await prisma.staff.findUnique({
    where: { id: staffId },
    select: { id: true, firstName: true, lastName: true, department: true, isActive: true },
  })
  if (!person) return NextResponse.json({ error: "Personel bulunamadı" }, { status: 404 })

  const rows = await prisma.officialNotice.findMany({
    where: { recipientStaffId: staffId, ...visibleNoticesWhere(actor) },
    select: {
      id: true, batchId: true, type: true, subject: true, body: true,
      createdAt: true, seenAt: true, remindedAt: true, remindCount: true, deletedAt: true,
      senderStaff: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  })
  const page = rows.slice(0, PAGE)
  const files = await attachmentsByOwner("notice", page.map((n) => n.batchId))
  return NextResponse.json({
    person,
    notices: page.reverse().map((n) => ({ ...n, attachments: files.get(n.batchId) ?? [] })),
    nextCursor: rows.length > PAGE ? page[0].id : null,
  })
}
