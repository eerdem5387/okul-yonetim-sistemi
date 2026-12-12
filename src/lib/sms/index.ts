/**
 * SMS gönderimi. Netgsm ortam değişkenleri tanımlı ve Ayarlar'da SMS açık değilse hiçbir şey
 * gönderilmez; yalnızca "disabled" kaydı tutulur. Günlük üst sınır aşılırsa "limit" kaydı tutulur.
 */
import { createHash } from "crypto"
import { prisma } from "@/lib/prisma"
import { getAppSetting } from "@/lib/settings/app-settings"
import { maskPhone, normalizeTrMobile } from "./phone"
import { netgsmConfigFromEnv, sendViaNetgsm } from "./netgsm"

export type SmsPurpose = "devamsizlik" | "duyuru" | "test"

export const SMS_SETTING_KEY = "sms"
export const SMS_DEFAULTS = {
  enabled: false,
  dailyLimit: 300,
  /** Hangi akışlar SMS gönderebilir */
  purposes: { devamsizlik: false, duyuru: false, test: true } as Record<SmsPurpose, boolean>,
}
export type SmsSettings = typeof SMS_DEFAULTS

export function smsProviderConfigured(): boolean {
  return netgsmConfigFromEnv() !== null
}

export type SendSmsInput = {
  to: string
  message: string
  purpose: SmsPurpose
  relatedId?: string
  createdById?: string
}

export type SendSmsOutcome = { status: "sent" | "failed" | "disabled" | "limit" | "invalid"; error?: string }

export async function sendSms(input: SendSmsInput): Promise<SendSmsOutcome> {
  const phone = normalizeTrMobile(input.to)
  if (!phone) return { status: "invalid", error: "Geçersiz cep telefonu numarası" }
  const message = input.message.trim().slice(0, 900)
  const settings = await getAppSetting(SMS_SETTING_KEY, SMS_DEFAULTS)
  const cfg = netgsmConfigFromEnv()

  const base = {
    phoneMasked: maskPhone(phone),
    phoneHash: createHash("sha256").update(phone).digest("hex"),
    message,
    purpose: input.purpose,
    relatedId: input.relatedId ?? null,
    createdById: input.createdById ?? null,
  }

  if (!cfg || !settings.enabled || !settings.purposes?.[input.purpose]) {
    await prisma.smsLog.create({ data: { ...base, status: "disabled", provider: cfg ? "netgsm" : "off" } })
    return { status: "disabled" }
  }

  const since = new Date()
  since.setHours(0, 0, 0, 0)
  const sentToday = await prisma.smsLog.count({ where: { status: "sent", createdAt: { gte: since } } })
  if (sentToday >= settings.dailyLimit) {
    await prisma.smsLog.create({ data: { ...base, status: "limit", provider: "netgsm", error: "Günlük üst sınır" } })
    return { status: "limit", error: "Günlük SMS üst sınırına ulaşıldı" }
  }

  const result = await sendViaNetgsm(cfg, phone, message)
  await prisma.smsLog.create({
    data: {
      ...base,
      provider: "netgsm",
      status: result.ok ? "sent" : "failed",
      providerRef: result.ok ? result.ref : null,
      error: result.ok ? null : result.error,
    },
  })
  return result.ok ? { status: "sent" } : { status: "failed", error: result.error }
}
