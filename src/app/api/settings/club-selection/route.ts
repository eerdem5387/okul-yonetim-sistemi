import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { setAppSetting } from "@/lib/settings/app-settings"
import { CLUB_SELECTION_KEY, getClubSelectionSettings } from "@/lib/clubs/selection-window"

export const dynamic = "force-dynamic"

/** GET: veli / herkese açık kulüp seçiminin açık olup olmadığı (ekranlar salt okunur görünüm için okur). */
export async function GET() {
  return NextResponse.json({ settings: await getClubSelectionSettings() })
}

/** PUT { parentSelectionOpen }: Kulüp Yönetimi düzenleme yetkisi gerekir. */
export async function PUT(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "clubs", action: "edit" })
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as { parentSelectionOpen?: unknown } | null
  if (!body || typeof body.parentSelectionOpen !== "boolean") {
    return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 })
  }
  const settings = { parentSelectionOpen: body.parentSelectionOpen }
  await setAppSetting(CLUB_SELECTION_KEY, settings, auth.value.staffId ?? null)
  return NextResponse.json({ settings })
}
