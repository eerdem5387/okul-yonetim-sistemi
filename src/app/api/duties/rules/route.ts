import { NextRequest, NextResponse } from "next/server"
import { resolveDutyEditor } from "@/lib/duties/access"
import { getAppSetting, setAppSetting } from "@/lib/settings/app-settings"
import { DEFAULT_DUTY_RULES, DUTY_SETTINGS_KEY, mergeDutyRules } from "@/lib/duties/rules"
import { DUTY_META_KEY } from "@/lib/duties/compute"

export async function GET(request: NextRequest) {
  const actor = await resolveDutyEditor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const [saved, meta] = await Promise.all([
    getAppSetting(DUTY_SETTINGS_KEY, DEFAULT_DUTY_RULES as unknown as Record<string, unknown>),
    getAppSetting(DUTY_META_KEY, { startDay: "" }),
  ])
  return NextResponse.json({ rules: mergeDutyRules(saved), defaults: DEFAULT_DUTY_RULES, trackingSince: meta.startDay || null })
}

export async function PUT(request: NextRequest) {
  const actor = await resolveDutyEditor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 })
  const rules = mergeDutyRules((body as { rules?: unknown }).rules)
  await setAppSetting(DUTY_SETTINGS_KEY, rules as unknown as Record<string, unknown>, actor.staffId)
  return NextResponse.json({ rules })
}
