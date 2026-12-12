import { NextResponse } from "next/server"
import { getAppSetting } from "@/lib/settings/app-settings"
import { MOBILE_VERSION_DEFAULTS, MOBILE_VERSION_KEY, mergeMobileVersion } from "@/lib/mobile/version"

export const dynamic = "force-dynamic"

/** Mobil uygulamanın açılışta sorduğu sürüm bilgisi (oturum gerekmez; gizli bilgi içermez). */
export async function GET() {
  const saved = await getAppSetting(MOBILE_VERSION_KEY, MOBILE_VERSION_DEFAULTS as unknown as Record<string, unknown>)
  return NextResponse.json(mergeMobileVersion(saved), { headers: { "Cache-Control": "public, max-age=60" } })
}
