import { NextRequest, NextResponse } from "next/server"
import { resolveActorWithPermission } from "@/lib/permissions"
import { getAppSetting, setAppSetting } from "@/lib/settings/app-settings"
import { MOBILE_VERSION_DEFAULTS, MOBILE_VERSION_KEY, isValidVersion, mergeMobileVersion } from "@/lib/mobile/version"

export async function GET(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "settings", "view")
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const saved = await getAppSetting(MOBILE_VERSION_KEY, MOBILE_VERSION_DEFAULTS as unknown as Record<string, unknown>)
  return NextResponse.json({ settings: mergeMobileVersion(saved) })
}

export async function PUT(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "settings", "edit")
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 })
  for (const platform of ["ios", "android"] as const) {
    const p = (body[platform] ?? {}) as Record<string, unknown>
    for (const field of ["minVersion", "latestVersion"] as const) {
      const v = typeof p[field] === "string" ? (p[field] as string).trim() : ""
      if (!isValidVersion(v)) {
        return NextResponse.json({ error: `Sürüm numarası 1.0.11 biçiminde olmalı (${platform === "ios" ? "iOS" : "Android"})` }, { status: 400 })
      }
    }
    const url = typeof p.url === "string" ? p.url.trim() : ""
    if (url && !/^https?:\/\//i.test(url)) {
      return NextResponse.json({ error: "Bağlantı http:// ya da https:// ile başlamalı" }, { status: 400 })
    }
  }
  const settings = mergeMobileVersion(body)
  await setAppSetting(MOBILE_VERSION_KEY, settings as unknown as Record<string, unknown>, actor.staffId ?? null)
  return NextResponse.json({ settings })
}
