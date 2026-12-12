import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveActorWithPermission } from "@/lib/permissions"
import { setAppSetting } from "@/lib/settings/app-settings"
import {
  EMAIL_SETTING_KEY,
  deliverLoggedEmail,
  emailProviderSummary,
  getEmailSettings,
  isValidEmail,
  type EmailSettings,
} from "@/lib/email"

export const maxDuration = 60

/** E-posta ayarları, SMTP durumu, adresi eksik personel ve son gönderimler */
export async function GET(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "settings", "view")
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const since = new Date()
  since.setHours(0, 0, 0, 0)
  const [settings, logs, sentToday, failedRecent, staff] = await Promise.all([
    getEmailSettings(),
    prisma.emailLog.findMany({ orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.emailLog.count({ where: { status: "sent", createdAt: { gte: since } } }),
    prisma.emailLog.count({ where: { status: "failed", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
    prisma.staff.findMany({
      where: { isActive: true },
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ])
  const missing = staff.filter((s) => !isValidEmail(s.email)).map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`.trim(), email: s.email }))
  return NextResponse.json({
    settings,
    provider: emailProviderSummary(),
    sentToday,
    failedRecent,
    activeStaff: staff.length,
    missing,
    logs,
  })
}

export async function PUT(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "settings", "edit")
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const body = (await request.json().catch(() => null)) as Partial<EmailSettings> | null
  if (!body) return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 })
  const current = await getEmailSettings()
  const next: EmailSettings = {
    enabled: Boolean(body.enabled ?? current.enabled),
    officialNotices: Boolean(body.officialNotices ?? current.officialNotices),
  }
  await setAppSetting(EMAIL_SETTING_KEY, next, actor.staffId)
  return NextResponse.json({ settings: next })
}

/** Deneme e-postası: işlemi yapan personelin kendi adresine */
export async function POST(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "settings", "edit")
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const me = await prisma.staff.findUnique({ where: { id: actor.staffId }, select: { email: true, firstName: true } })
  if (!isValidEmail(me?.email)) {
    return NextResponse.json({ error: "Personel kaydınızda geçerli bir e-posta adresi yok" }, { status: 400 })
  }
  const log = await prisma.emailLog.create({
    data: { toAddress: me.email.trim(), toStaffId: actor.staffId, subject: "Deneme e-postası", purpose: "test", status: "pending", createdById: actor.staffId },
  })
  const status = await deliverLoggedEmail(log.id, {
    subject: "Levent Okulları · Deneme e-postası",
    text: `Merhaba ${me.firstName},\n\nYönetim sisteminin e-posta gönderimi çalışıyor.`,
    html: `<p>Merhaba ${me.firstName.replace(/[<>&]/g, "")},</p><p>Yönetim sisteminin e-posta gönderimi çalışıyor.</p>`,
  })
  const row = await prisma.emailLog.findUnique({ where: { id: log.id } })
  if (status !== "sent") {
    return NextResponse.json(
      { error: status === "disabled" ? "SMTP ortam değişkenleri tanımlı değil" : `Gönderilemedi: ${row?.error ?? "bilinmeyen hata"}` },
      { status: 400 }
    )
  }
  return NextResponse.json({ ok: true, to: me.email })
}
