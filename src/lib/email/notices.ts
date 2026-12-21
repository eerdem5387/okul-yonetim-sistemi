import { prisma } from "@/lib/prisma"
import { STAFF_DEPARTMENT_LABELS } from "@/lib/hr/constants"
import { fetchAttachmentBytes } from "@/lib/comms/attachments"
import { MAX_EMAIL_ATTEMPTS, deliverLoggedEmail, getEmailSettings, isValidEmail, type EmailAttachment } from "./index"
import { buildNoticeEmail } from "./notice-email"

const PURPOSE = "resmi_ileti"

/**
 * Bir gönderimin (batch) alıcılarına e-posta kaydı açar ve gönderir. Adresi olmayan alıcı için
 * "no_address" kaydı tutulur (teslim durumunda görünür). Uygulama içi iletiyi hiçbir koşulda bozmaz.
 */
export async function emailNoticeBatch(batchId: string, createdById: string | null): Promise<void> {
  const settings = await getEmailSettings()
  if (!settings.enabled || !settings.officialNotices) return
  const notices = await prisma.officialNotice.findMany({
    where: { batchId, deletedAt: null },
    select: { id: true, subject: true, recipientStaff: { select: { id: true, email: true } } },
  })
  const existing = new Set(
    (await prisma.emailLog.findMany({ where: { relatedId: { in: notices.map((n) => n.id) } }, select: { relatedId: true } })).map(
      (l) => l.relatedId
    )
  )
  const toSend: string[] = []
  for (const n of notices) {
    if (existing.has(n.id)) continue
    const email = n.recipientStaff.email?.trim() ?? ""
    const valid = isValidEmail(email)
    const log = await prisma.emailLog.create({
      data: {
        toAddress: valid ? email.toLowerCase() : email,
        toStaffId: n.recipientStaff.id,
        subject: n.subject.slice(0, 300),
        purpose: PURPOSE,
        relatedId: n.id,
        status: valid ? "pending" : "no_address",
        error: valid ? null : email ? "Geçersiz e-posta adresi" : "Personel kaydında e-posta adresi yok",
        createdById,
      },
    })
    if (valid) toSend.push(log.id)
  }
  await sendAll(toSend)
}

/** SMTP bağlantı havuzu kadar eşzamanlı; ekli gönderim de süre sınırına sığsın */
const PARALLEL = 3

async function sendAll(logIds: string[]) {
  const files: FileCache = new Map()
  const queue = [...logIds]
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        await sendNoticeEmail(id, files).catch((e) => console.error("[email/notices]", e))
      }
    })
  )
}

type FileCache = Map<string, Promise<EmailAttachment[]>>

/** Aynı gönderimin ekleri depodan bir kez okunur */
function batchFiles(batchId: string, cache: FileCache): Promise<EmailAttachment[]> {
  let p = cache.get(batchId)
  if (!p) {
    p = loadBatchFiles(batchId)
    cache.set(batchId, p)
    // Geçici depo hatası sonraki alıcıları da düşürmesin
    p.catch(() => cache.delete(batchId))
  }
  return p
}

async function loadBatchFiles(batchId: string): Promise<EmailAttachment[]> {
  const rows = await prisma.commsAttachment.findMany({
    where: { ownerType: "notice", ownerId: batchId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
  return Promise.all(
    rows.map(async (r) => ({ filename: r.name, contentType: r.mimeType, content: await fetchAttachmentBytes(r.url) }))
  )
}

async function sendNoticeEmail(logId: string, cache: FileCache) {
  const log = await prisma.emailLog.findUnique({ where: { id: logId }, select: { relatedId: true } })
  if (!log?.relatedId) return
  const n = await prisma.officialNotice.findUnique({
    where: { id: log.relatedId },
    include: {
      senderStaff: { select: { firstName: true, lastName: true, department: true, email: true } },
      recipientStaff: { select: { firstName: true, lastName: true } },
    },
  })
  if (!n || n.deletedAt) {
    await prisma.emailLog.update({ where: { id: logId }, data: { status: "failed", error: "İleti geri çekildi" } })
    return
  }
  let attachments: EmailAttachment[]
  try {
    attachments = await batchFiles(n.batchId, cache)
  } catch (e) {
    // Eksiz tebliğ gönderilmez; cron yeniden dener
    await prisma.emailLog.update({
      where: { id: logId },
      data: { status: "failed", attempts: { increment: 1 }, error: (e instanceof Error ? e.message : String(e)).slice(0, 500) },
    })
    return
  }
  const content = buildNoticeEmail({
    noticeId: n.id,
    type: n.type,
    subject: n.subject,
    body: n.body,
    createdAt: n.createdAt,
    senderName: `${n.senderStaff.firstName} ${n.senderStaff.lastName}`.trim(),
    senderTitle: STAFF_DEPARTMENT_LABELS[n.senderStaff.department] || "",
    recipientName: `${n.recipientStaff.firstName} ${n.recipientStaff.lastName}`.trim(),
    attachmentNames: attachments.map((a) => a.filename),
  })
  await deliverLoggedEmail(logId, { ...content, attachments, replyTo: n.senderStaff.email })
}

/** Cron: yarıda kalmış ya da başarısız resmi ileti e-postalarını yeniden dener (en çok 3 deneme, 3 gün içinde). */
export async function retryNoticeEmails(limit = 200): Promise<{ retried: number }> {
  const settings = await getEmailSettings()
  if (!settings.enabled || !settings.officialNotices) return { retried: 0 }
  const now = Date.now()
  const rows = await prisma.emailLog.findMany({
    where: {
      purpose: PURPOSE,
      attempts: { lt: MAX_EMAIL_ATTEMPTS },
      createdAt: { gte: new Date(now - 3 * 86_400_000) },
      OR: [
        { status: "failed" },
        { status: "disabled" },
        { status: "pending", updatedAt: { lt: new Date(now - 10 * 60_000) } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true },
  })
  await sendAll(rows.map((r) => r.id))
  return { retried: rows.length }
}

export type NoticeEmailStatus = { status: string; sentAt: Date | null; toAddress: string; error: string | null }

/** Teslim durumu: iletinin en son e-posta kaydı */
export async function noticeEmailStatuses(noticeIds: string[]): Promise<Map<string, NoticeEmailStatus>> {
  const logs = await prisma.emailLog.findMany({
    where: { relatedId: { in: noticeIds }, purpose: PURPOSE },
    orderBy: { createdAt: "asc" },
    select: { relatedId: true, status: true, sentAt: true, toAddress: true, error: true },
  })
  const map = new Map<string, NoticeEmailStatus>()
  for (const l of logs) if (l.relatedId) map.set(l.relatedId, { status: l.status, sentAt: l.sentAt, toAddress: l.toAddress, error: l.error })
  return map
}
