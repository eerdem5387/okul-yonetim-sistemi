/**
 * SMTP ile e-posta gönderimi. SMTP_HOST / SMTP_USER / SMTP_PASS tanımlı değilse ya da Ayarlar'da
 * kapalıysa gönderilmez; kayıt "disabled" olarak tutulur. Her gönderim email_logs'a yazılır.
 */
import nodemailer, { type Transporter } from "nodemailer"
import { prisma } from "@/lib/prisma"
import { getAppSetting } from "@/lib/settings/app-settings"

export const EMAIL_SETTING_KEY = "email"
export const EMAIL_DEFAULTS = {
  enabled: true,
  /** İhtar, talimat ve duyurular e-posta ile de gönderilsin */
  officialNotices: true,
}
export type EmailSettings = typeof EMAIL_DEFAULTS

export const MAX_EMAIL_ATTEMPTS = 3

type SmtpConfig = { host: string; port: number; user: string; pass: string; from: string; fromName: string }

export function smtpConfigFromEnv(): SmtpConfig | null {
  const host = process.env.SMTP_HOST?.trim()
  const user = process.env.SMTP_USER?.trim()
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "")
  if (!host || !user || !pass) return null
  const port = Number(process.env.SMTP_PORT) || 465
  return {
    host,
    port,
    user,
    pass,
    from: process.env.SMTP_FROM?.trim() || user,
    fromName: process.env.SMTP_FROM_NAME?.trim() || "Levent Okulları",
  }
}

export function emailProviderConfigured(): boolean {
  return smtpConfigFromEnv() !== null
}

/** Görüntüleme için: kullanıcı adı ve sunucu (şifre asla) */
export function emailProviderSummary(): { host: string; from: string } | null {
  const c = smtpConfigFromEnv()
  return c ? { host: `${c.host}:${c.port}`, from: c.from } : null
}

let transporter: Transporter | null = null
let transporterKey = ""

function getTransporter(c: SmtpConfig): Transporter {
  const key = `${c.host}|${c.port}|${c.user}`
  if (!transporter || transporterKey !== key) {
    transporter = nodemailer.createTransport({
      host: c.host,
      port: c.port,
      secure: c.port === 465,
      auth: { user: c.user, pass: c.pass },
      pool: true,
      maxConnections: 3,
      maxMessages: 100,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    })
    transporterKey = key
  }
  return transporter
}

export function isValidEmail(v: string | null | undefined): v is string {
  return Boolean(v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()))
}

export type EmailAttachment = { filename: string; content: Buffer; contentType: string }
export type EmailContent = { subject: string; html: string; text: string; replyTo?: string | null; attachments?: EmailAttachment[] }

/** Kayıtlı (email_logs) bir e-postayı gönderir ve kaydı günceller. */
export async function deliverLoggedEmail(logId: string, content: EmailContent): Promise<"sent" | "failed" | "disabled"> {
  const config = smtpConfigFromEnv()
  const log = await prisma.emailLog.findUnique({ where: { id: logId } })
  if (!log || log.status === "sent") return "sent"
  if (!config) {
    await prisma.emailLog.update({ where: { id: logId }, data: { status: "disabled", error: "SMTP tanımlı değil" } })
    return "disabled"
  }
  try {
    const info = await getTransporter(config).sendMail({
      from: { name: config.fromName, address: config.from },
      to: log.toAddress,
      replyTo: isValidEmail(content.replyTo) ? content.replyTo : undefined,
      subject: content.subject,
      html: content.html,
      text: content.text,
      attachments: content.attachments,
      headers: { "X-Levent-Kayit": log.relatedId ?? log.id, "Auto-Submitted": "auto-generated" },
    })
    const rejected = (info.rejected ?? []).length > 0
    await prisma.emailLog.update({
      where: { id: logId },
      data: {
        status: rejected ? "failed" : "sent",
        attempts: { increment: 1 },
        messageId: info.messageId ?? null,
        response: String(info.response ?? "").slice(0, 500),
        error: rejected ? "Sunucu alıcıyı reddetti" : null,
        sentAt: rejected ? null : new Date(),
      },
    })
    return rejected ? "failed" : "sent"
  } catch (e) {
    await prisma.emailLog.update({
      where: { id: logId },
      data: { status: "failed", attempts: { increment: 1 }, error: (e instanceof Error ? e.message : String(e)).slice(0, 500) },
    })
    return "failed"
  }
}

export async function getEmailSettings(): Promise<EmailSettings> {
  return getAppSetting(EMAIL_SETTING_KEY, EMAIL_DEFAULTS)
}
