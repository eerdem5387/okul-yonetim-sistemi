import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { canDeleteComms, clampText, COMMS_LIMITS } from "@/lib/comms/access"
import { resolveCommsActor } from "@/lib/comms/identity"
import { PARENT_DISPLAY_SELECT, parentDisplayName, resolveGroupAccess } from "@/lib/comms/groups"
import { actorKey, actorName, REPORT_REASONS } from "@/lib/comms/moderation"
import { listRequestApproverIds, notifyStaffComms } from "@/lib/comms/notify"

export const dynamic = "force-dynamic"

/** Yönetim: şikâyet listesi (bekleyenler önce) */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!canDeleteComms(actor.department)) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const [open, closed] = await Promise.all([
    prisma.commsReport.findMany({ where: { resolvedAt: null }, orderBy: { createdAt: "asc" }, take: 200 }),
    prisma.commsReport.findMany({ where: { resolvedAt: { not: null } }, orderBy: { resolvedAt: "desc" }, take: 50 }),
  ])
  return NextResponse.json({ reports: [...open, ...closed] })
}

/** Mesajı şikâyet et */
export async function POST(request: NextRequest) {
  const actor = await resolveCommsActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const body = await request.json().catch(() => null)
  if (!REPORT_REASONS.includes(body?.reason)) return NextResponse.json({ error: "Şikâyet nedeni seçin" }, { status: 400 })

  const msg =
    typeof body?.messageId === "string"
      ? await prisma.classGroupMessage.findUnique({
          where: { id: body.messageId },
          include: {
            senderStaff: { select: { firstName: true, lastName: true } },
            senderParent: { select: PARENT_DISPLAY_SELECT },
          },
        })
      : null
  const access = msg ? await resolveGroupAccess(msg.classGroupId, actor) : null
  if (!msg || !access) return NextResponse.json({ error: "Mesaj bulunamadı" }, { status: 404 })

  const reporterKey = actorKey(actor)
  const senderKey = msg.senderStaffId
    ? `staff:${msg.senderStaffId}`
    : msg.senderParentId
      ? `parent:${msg.senderParentId}`
      : null
  if (senderKey === reporterKey) return NextResponse.json({ error: "Kendi mesajınızı şikâyet edemezsiniz" }, { status: 400 })

  const key = { messageId: msg.id, reporterKey }
  if (await prisma.commsReport.findUnique({ where: { messageId_reporterKey: key }, select: { id: true } })) {
    return NextResponse.json({ ok: true, already: true })
  }
  await prisma.commsReport.create({
    data: {
      ...key,
      classGroupId: msg.classGroupId,
      groupTitle: access.group.title,
      reporterName: actorName(actor),
      senderKey,
      senderName: msg.senderStaff
        ? `${msg.senderStaff.firstName} ${msg.senderStaff.lastName}`.trim()
        : msg.senderParent
          ? parentDisplayName(msg.senderParent)
          : "Silinmiş kullanıcı",
      reason: body.reason,
      note: clampText(body?.note, COMMS_LIMITS.note) || null,
      messageBody: msg.body,
      attachmentUrl: msg.attachmentUrl,
      attachmentName: msg.attachmentName,
    },
  })
  notifyStaffComms({
    staffIds: await listRequestApproverIds(),
    title: "Mesaj şikâyeti",
    body: `${access.group.title}: ${body.reason}`,
    data: { kind: "comms_report", tab: "reports" },
    priority: "HIGH",
    official: true,
  })
  return NextResponse.json({ ok: true }, { status: 201 })
}
