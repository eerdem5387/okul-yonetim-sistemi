import { NextResponse, after } from "next/server"
import type { NextRequest } from "next/server"
import { randomUUID } from "crypto"
import type { OfficialNoticeType, StaffDepartment } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import {
  canSendOfficialNotice,
  clampText,
  COMMS_LIMITS,
  filterOfficialNoticeRecipientIds,
  listOfficialNoticeRecipients,
} from "@/lib/comms/access"
import { analyzeTemplate, autoLabel, formatFills, missingAutos, missingFills, renderTemplate } from "@/lib/comms/placeholders"
import { PERSON_SELECT, readFills, recipientValues, senderValues } from "@/lib/comms/personalize"
import { NOTICE_TYPE_LABEL } from "@/lib/comms/labels"
import { notifyStaffComms } from "@/lib/comms/notify"
import {
  AttachmentError,
  assertDraftAttachments,
  attachmentsByOwner,
  claimAttachments,
  readAttachmentIds,
  releaseAttachments,
} from "@/lib/comms/attachments"
import { emailNoticeBatch } from "@/lib/email/notices"

export const dynamic = "force-dynamic"
// E-posta gönderimi yanıt döndükten sonra sürer
export const maxDuration = 300

const TYPES: OfficialNoticeType[] = ["IHTAR", "TALIMAT", "PERSONEL_DUYURU"]

const STAFF_SELECT = { id: true, firstName: true, lastName: true, department: true } as const

/** Gelen kutusu (box=inbox) veya kişinin gönderdiği satırlar (box=sent, eski istemciler için). */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })

  const box = request.nextUrl.searchParams.get("box") || "inbox"
  const where =
    box === "sent"
      ? { senderStaffId: actor.staffId, deletedAt: null }
      : { recipientStaffId: actor.staffId, deletedAt: null }

  const notices = await prisma.officialNotice.findMany({
    where,
    include: {
      senderStaff: { select: STAFF_SELECT },
      recipientStaff: { select: STAFF_SELECT },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  })
  const files = await attachmentsByOwner("notice", notices.map((n) => n.batchId))
  return NextResponse.json({ notices: notices.map((n) => ({ ...n, attachments: files.get(n.batchId) ?? [] })) })
}

export async function POST(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!(await canSendOfficialNotice(actor.staffId, actor.department))) {
    return NextResponse.json({ error: "Resmi ileti gönderme yetkiniz yok" }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const type = body?.type as OfficialNoticeType
  const subject = clampText(body?.subject, COMMS_LIMITS.subject)
  const text = clampText(body?.body, COMMS_LIMITS.body)
  const templateId = body?.templateId ? String(body.templateId) : null
  const allStaff = Boolean(body?.allStaff)
  const departments: StaffDepartment[] = Array.isArray(body?.departments)
    ? body.departments.map(String)
    : []
  const recipientIds: string[] = Array.isArray(body?.recipientStaffIds)
    ? body.recipientStaffIds.map(String)
    : []

  if (!TYPES.includes(type) || !subject || !text) {
    return NextResponse.json({ error: "Tür, konu ve metin zorunlu" }, { status: 400 })
  }

  let targets: string[]
  if (allStaff || departments.length) {
    const rows = await listOfficialNoticeRecipients(actor.staffId)
    const deptSet = new Set(departments)
    const fromDepts = rows.filter((r) => allStaff || deptSet.has(r.department)).map((r) => r.id)
    const extra = recipientIds.length ? await filterOfficialNoticeRecipientIds(recipientIds, actor.staffId) : []
    targets = [...new Set([...fromDepts, ...extra])]
  } else {
    targets = await filterOfficialNoticeRecipientIds(recipientIds, actor.staffId)
  }
  if (targets.length === 0) {
    return NextResponse.json(
      { error: "En az bir alıcı seçin (gönderim yetkilileri alıcı olamaz)" },
      { status: 400 }
    )
  }

  if (templateId) {
    const tpl = await prisma.commsTemplate.findFirst({ where: { id: templateId, isActive: true } })
    if (!tpl) return NextResponse.json({ error: "Şablon bulunamadı" }, { status: 400 })
  }

  const [recipients, sender] = await Promise.all([
    prisma.staff.findMany({ where: { id: { in: targets } }, select: PERSON_SELECT }),
    prisma.staff.findUniqueOrThrow({ where: { id: actor.staffId }, select: PERSON_SELECT }),
  ])

  const analysis = analyzeTemplate("notice", subject, text)
  if (analysis.unknown.length) {
    return NextResponse.json({ error: `Tanınmayan alan: ${analysis.unknown.join(", ")}` }, { status: 400 })
  }
  const shared = readFills(body?.fields)
  const perPerson = new Map<string, unknown>(
    body?.recipientFields && typeof body.recipientFields === "object" ? Object.entries(body.recipientFields) : []
  )
  const common = senderValues(sender, new Date())

  // Her alıcının metni ayrı hazırlanır; tek bir eksik bile varsa hiçbir kayıt oluşmaz
  const problems: string[] = []
  const rendered = recipients.map((r) => {
    const auto = { ...common, ...recipientValues(r) }
    const fills = { ...shared, ...readFills(perPerson.get(r.id)) }
    const missing = [
      ...missingFills(analysis.fills, fills),
      ...missingAutos(analysis.autos, auto).map((k) => `${autoLabel(k)} (kayıtlı değil)`),
    ]
    if (missing.length) problems.push(`${r.firstName} ${r.lastName}: ${missing.join(", ")}`)
    const values = formatFills(fills)
    return {
      id: r.id,
      subject: renderTemplate(subject, "notice", auto, values),
      body: renderTemplate(text, "notice", auto, values),
    }
  })
  if (problems.length) {
    const more = problems.length > 3 ? ` ve ${problems.length - 3} kişi daha` : ""
    return NextResponse.json({ error: `Doldurulmamış alan var. ${problems.slice(0, 3).join(" · ")}${more}` }, { status: 400 })
  }

  const attachmentIds = readAttachmentIds(body?.attachmentIds)
  try {
    await assertDraftAttachments(attachmentIds, actor.staffId)
  } catch (e) {
    if (e instanceof AttachmentError) return NextResponse.json({ error: e.message }, { status: 400 })
    throw e
  }

  const batchId = randomUUID()
  try {
    // Önce dosyalar bağlanır: alıcı iletiyi eksiz görmesin
    await claimAttachments(attachmentIds, actor.staffId, "notice", batchId)
    await prisma.officialNotice.createMany({
      data: rendered.map((r) => ({
        type,
        templateId,
        subject: r.subject,
        body: r.body,
        senderStaffId: actor.staffId,
        recipientStaffId: r.id,
        batchId,
      })),
    })
  } catch (e) {
    if (e instanceof AttachmentError) return NextResponse.json({ error: e.message }, { status: 409 })
    if (attachmentIds.length) await releaseAttachments("notice", batchId)
    throw e
  }

  const label = NOTICE_TYPE_LABEL[type]
  notifyStaffComms({
    staffIds: rendered.map((r) => r.id),
    title: `Yeni ${label.toLocaleLowerCase("tr-TR")} · ${actor.firstName} ${actor.lastName}`.trim(),
    body: label,
    // Bildirimde de kişi kendi adına yazılmış konuyu görür
    bodyById: Object.fromEntries(rendered.map((r) => [r.id, r.subject])),
    data: { kind: "comms_notice", tab: "inbox" },
    priority: type === "IHTAR" ? "HIGH" : "NORMAL",
    official: true,
  })

  // Resmi ileti e-posta ile de tebliğ edilir (yanıtı bekletmez; başarısızlar cron ile yeniden denenir)
  after(async () => {
    try {
      await emailNoticeBatch(batchId, actor.staffId)
    } catch (e) {
      console.error("[comms/notices] e-posta gönderimi", e)
    }
  })

  return NextResponse.json({ ok: true, batchId, count: rendered.length }, { status: 201 })
}
