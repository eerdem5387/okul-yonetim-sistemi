import type { OfficialNoticeType } from "@prisma/client"
import { NOTICE_TYPE_LABEL } from "@/lib/comms/labels"

const SCHOOL_NAME = process.env.SCHOOL_NAME?.trim() || "RİZE LEVENT KOLEJİ"
const APP_URL = (process.env.APP_URL?.trim() || "https://yonetim.leventokullari.com").replace(/\/$/, "")

function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function formatTrDateTime(d: Date): string {
  return d.toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export type NoticeEmailInput = {
  noticeId: string
  type: OfficialNoticeType
  subject: string
  body: string
  createdAt: Date
  senderName: string
  senderTitle: string
  recipientName: string
  attachmentNames?: string[]
}

/** Resmi iletinin e-posta hâli: uygulamadaki metnin aynısı, gönderen, tarih ve kayıt numarası. */
export function buildNoticeEmail(n: NoticeEmailInput): { subject: string; html: string; text: string } {
  const label = NOTICE_TYPE_LABEL[n.type]
  const date = formatTrDateTime(n.createdAt)
  const ref = n.noticeId
  const link = `${APP_URL}/mesajlar`
  const subject = `[${label}] ${n.subject}`
  // E-postada gönderenin adı yazılmaz, yalnızca görevi (Kurucu, Müdür, …)
  const sender = n.senderTitle || "Okul Yönetimi"
  const notice =
    "Bu ileti, Levent Okulları Yönetim Sistemi üzerinden size gönderilen resmi iletinin e-posta ile bildirimidir. " +
    "İletinin aslı sistemde kayıtlıdır; uygulamaya girerek görüntüleyip onaylamanız gerekir."

  // Şablon metni zaten hitapla başlıyorsa ikinci kez yazılmaz
  const hasGreeting = /^\s*(sayın|sevgili|değerli)\b/i.test(n.body)
  const files = n.attachmentNames ?? []
  const text = [
    SCHOOL_NAME,
    `${label.toLocaleUpperCase("tr-TR")}`,
    "",
    ...(hasGreeting ? [] : [`Sayın ${n.recipientName},`, ""]),
    `Konu: ${n.subject}`,
    "",
    n.body,
    "",
    ...(files.length ? [`Ekler (${files.length}): ${files.join(", ")}`, ""] : []),
    `Gönderen: ${sender}`,
    `Tarih: ${date}`,
    `Kayıt no: ${ref}`,
    "",
    notice,
    `Uygulamada görüntüle: ${link}`,
    "",
    "Bu adres yalnızca gönderim içindir; yanıtlar okunmayabilir.",
  ].join("\n")

  const bodyHtml = esc(n.body).replace(/\r?\n/g, "<br>")
  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0">
<tr><td style="padding:20px 24px;border-bottom:1px solid #e2e8f0">
<div style="font-size:13px;font-weight:bold;letter-spacing:.04em;color:#334155">${esc(SCHOOL_NAME)}</div>
<div style="margin-top:6px;font-size:20px;font-weight:bold;color:${n.type === "IHTAR" ? "#b91c1c" : "#1d4ed8"}">${esc(label.toLocaleUpperCase("tr-TR"))}</div>
</td></tr>
<tr><td style="padding:20px 24px;font-size:15px;line-height:1.6">
${hasGreeting ? "" : `<p style="margin:0 0 12px">Sayın ${esc(n.recipientName)},</p>`}
<p style="margin:0 0 12px"><strong>Konu:</strong> ${esc(n.subject)}</p>
<div style="margin:0 0 16px">${bodyHtml}</div>
${files.length ? `<p style="margin:0 0 16px"><strong>Ekler:</strong> ${files.map(esc).join(", ")}</p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:13px;color:#475569">
<tr><td style="padding:2px 12px 2px 0">Gönderen</td><td>${esc(sender)}</td></tr>
<tr><td style="padding:2px 12px 2px 0">Tarih</td><td>${esc(date)}</td></tr>
<tr><td style="padding:2px 12px 2px 0">Kayıt no</td><td>${esc(ref)}</td></tr>
</table>
</td></tr>
<tr><td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;border-radius:0 0 12px 12px;font-size:12px;line-height:1.5;color:#64748b">
${esc(notice)}<br>
<a href="${esc(link)}" style="color:#1d4ed8">Uygulamada görüntüle</a> · Bu adres yalnızca gönderim içindir.
</td></tr>
</table></td></tr></table></body></html>`

  return { subject, html, text }
}
