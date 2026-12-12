import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveActorWithPermission } from "@/lib/permissions"
import { getAppSetting, setAppSetting } from "@/lib/settings/app-settings"
import { SMS_DEFAULTS, SMS_SETTING_KEY, sendSms, smsProviderConfigured, type SmsSettings } from "@/lib/sms"

/** SMS ayarları, sağlayıcı durumu ve son gönderimler */
export async function GET(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "settings", "view")
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const settings = await getAppSetting(SMS_SETTING_KEY, SMS_DEFAULTS)
  const since = new Date()
  since.setHours(0, 0, 0, 0)
  const [logs, sentToday] = await Promise.all([
    prisma.smsLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.smsLog.count({ where: { status: "sent", createdAt: { gte: since } } }),
  ])
  return NextResponse.json({ settings, providerConfigured: smsProviderConfigured(), sentToday, logs })
}

export async function PUT(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "settings", "edit")
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const body = (await request.json().catch(() => null)) as Partial<SmsSettings> | null
  if (!body) return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 })
  const current = await getAppSetting(SMS_SETTING_KEY, SMS_DEFAULTS)
  const dailyLimit = Math.max(0, Math.min(10_000, Math.round(Number(body.dailyLimit ?? current.dailyLimit))))
  const next: SmsSettings = {
    enabled: Boolean(body.enabled ?? current.enabled),
    dailyLimit: Number.isFinite(dailyLimit) ? dailyLimit : current.dailyLimit,
    purposes: {
      devamsizlik: Boolean(body.purposes?.devamsizlik ?? current.purposes.devamsizlik),
      duyuru: Boolean(body.purposes?.duyuru ?? current.purposes.duyuru),
      test: true,
    },
  }
  await setAppSetting(SMS_SETTING_KEY, next, actor.staffId)
  return NextResponse.json({ settings: next })
}

/** Deneme SMS'i (yalnızca ayar düzenleme yetkisiyle; kendi telefonunuza) */
export async function POST(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "settings", "edit")
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const body = (await request.json().catch(() => null)) as { phone?: string } | null
  if (!body?.phone) return NextResponse.json({ error: "Telefon numarası gerekli" }, { status: 400 })
  const outcome = await sendSms({
    to: body.phone,
    message: "Okul Yönetim Sistemi deneme mesajıdır.",
    purpose: "test",
    createdById: actor.staffId,
  })
  return NextResponse.json(outcome, { status: outcome.status === "invalid" ? 400 : 200 })
}
