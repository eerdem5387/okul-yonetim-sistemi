import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { randomUUID } from "crypto"
import type { Prisma, StaffCommsRequestStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { canCreateRequest, clampText, COMMS_LIMITS, decidableRequestsWhere } from "@/lib/comms/access"
import { listRequestApproverIds, notifyStaffComms } from "@/lib/comms/notify"
import { analyzeTemplate, formatFills, missingFills, renderTemplate } from "@/lib/comms/placeholders"
import { PERSON_SELECT, readFills, senderValues } from "@/lib/comms/personalize"
import {
  AttachmentError,
  assertDraftAttachments,
  attachmentsByOwner,
  claimAttachments,
  readAttachmentIds,
  releaseAttachments,
} from "@/lib/comms/attachments"
import { REQUEST_INCLUDE } from "@/lib/comms/requests"

export const dynamic = "force-dynamic"

const STATUSES: StaffCommsRequestStatus[] = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"]

/**
 * box=all|inbox (kişinin yanıtlayabileceği talepler) veya mine (kendi talepleri).
 * mine: yanıt döndükten sonra yeni kararlar "görüldü" sayılır; istemci `newDecision` ile vurgular.
 */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })

  const sp = request.nextUrl.searchParams
  const decidable = decidableRequestsWhere(actor.department)
  const box = sp.get("box") || (decidable ? "all" : "mine")
  const status = sp.get("status") as StaffCommsRequestStatus | null

  const base: Prisma.StaffCommsRequestWhereInput =
    box === "inbox" && decidable
      ? { ...decidable, status: "PENDING" }
      : box === "all" && decidable
        ? decidable
        : { requesterStaffId: actor.staffId }
  const where: Prisma.StaffCommsRequestWhereInput = {
    ...base,
    ...(status && STATUSES.includes(status) ? { status } : {}),
  }

  const rows = await prisma.staffCommsRequest.findMany({
    where,
    include: REQUEST_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 300,
  })

  const mine = !(decidable && (box === "all" || box === "inbox"))
  const files = await attachmentsByOwner("request", rows.map((r) => r.id))
  const requests = rows.map((r) => ({
    ...r,
    attachments: files.get(r.id) ?? [],
    newDecision: mine && r.requesterStaffId === actor.staffId && !!r.decidedAt && !r.decisionSeenAt,
  }))

  if (mine) {
    const ids = requests.filter((r) => r.newDecision).map((r) => r.id)
    if (ids.length) {
      await prisma.staffCommsRequest.updateMany({
        where: { id: { in: ids } },
        data: { decisionSeenAt: new Date() },
      })
    }
  }

  return NextResponse.json({ requests })
}

export async function POST(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!canCreateRequest(actor.department)) {
    return NextResponse.json({ error: "Kurucu talep oluşturmaz; gelen talepleri yanıtlar" }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const subject = clampText(body?.subject, COMMS_LIMITS.subject)
  const text = clampText(body?.body, COMMS_LIMITS.body)
  const templateId = body?.templateId ? String(body.templateId) : null
  if (!subject || !text) {
    return NextResponse.json({ error: "Konu ve açıklama zorunlu" }, { status: 400 })
  }
  if (templateId) {
    const tpl = await prisma.commsTemplate.findFirst({
      where: { id: templateId, kind: "PERSONEL_TALEP", isActive: true },
    })
    if (!tpl) return NextResponse.json({ error: "Talep şablonu bulunamadı" }, { status: 400 })
  }

  const analysis = analyzeTemplate("request", subject, text)
  const fills = readFills(body?.fields)
  const missing = missingFills(analysis.fills, fills)
  if (analysis.unknown.length || missing.length) {
    return NextResponse.json(
      {
        error: analysis.unknown.length
          ? `Tanınmayan alan: ${analysis.unknown.join(", ")}`
          : `Doldurulmamış alan var: ${missing.join(", ")}`,
      },
      { status: 400 }
    )
  }
  const attachmentIds = readAttachmentIds(body?.attachmentIds)
  try {
    await assertDraftAttachments(attachmentIds, actor.staffId)
  } catch (e) {
    if (e instanceof AttachmentError) return NextResponse.json({ error: e.message }, { status: 400 })
    throw e
  }

  const requester = await prisma.staff.findUniqueOrThrow({ where: { id: actor.staffId }, select: PERSON_SELECT })
  const auto = senderValues(requester, new Date())
  const values = formatFills(fills)
  const finalSubject = renderTemplate(subject, "request", auto, values)

  const requestId = randomUUID()
  try {
    await claimAttachments(attachmentIds, actor.staffId, "request", requestId)
  } catch (e) {
    if (e instanceof AttachmentError) return NextResponse.json({ error: e.message }, { status: 409 })
    throw e
  }
  const row = await prisma.staffCommsRequest.create({
    data: {
      id: requestId,
      templateId,
      subject: finalSubject,
      body: renderTemplate(text, "request", auto, values),
      requesterStaffId: actor.staffId,
    },
  }).catch(async (e) => {
    if (attachmentIds.length) await releaseAttachments("request", requestId)
    throw e
  })

  const approvers = await listRequestApproverIds(actor.department)
  notifyStaffComms({
    staffIds: approvers,
    title: `Yeni talep · ${actor.firstName} ${actor.lastName}`.trim(),
    body: finalSubject,
    data: { kind: "comms_request_new", tab: "requests", id: row.id },
    priority: "HIGH",
    official: true,
  })

  return NextResponse.json({ request: row }, { status: 201 })
}
