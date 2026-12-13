import { NextResponse, type NextRequest } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { isSuperAdmin } from "@/lib/permissions"
import { setAppSetting } from "@/lib/settings/app-settings"
import { jsonError, readJson } from "@/lib/wallet/http"
import { getWalletSettingsRaw, WALLET_SETTINGS_KEY, type WalletSettings } from "@/lib/wallet/settings"

/** Modülü açma/kapama ve tutar sınırları: yalnızca sistem yöneticisi ve kurucu */
export async function PUT(request: NextRequest) {
  const staff = await resolveStaffActor(request)
  if (!staff) return jsonError("Oturum geçersiz.", 401)
  if (!isSuperAdmin(staff.department, staff.staffId) && staff.department !== "KURUCU") {
    return jsonError("Bu ayarları yalnızca kurucu ve sistem yöneticisi değiştirebilir.", 403)
  }
  const body = await readJson<WalletSettings>(request)
  const current = await getWalletSettingsRaw()
  const next: WalletSettings = { ...current }
  if (typeof body.enabled === "boolean") next.enabled = body.enabled
  for (const key of ["manualTopUpApprovalThreshold", "manualTopUpMax", "offlineDailyCap", "vposMin", "vposMax"] as const) {
    const v = body[key]
    if (v === undefined) continue
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000 || Math.round(n * 100) !== n * 100) {
      return jsonError("Tutarlar 0 ile 1.000.000 arasında, en fazla iki ondalık olmalı.", 400)
    }
    next[key] = n
  }
  if (body.vposQuickAmounts !== undefined) {
    const list = Array.isArray(body.vposQuickAmounts) ? body.vposQuickAmounts.map(Number) : []
    if (list.length > 6 || list.some((n) => !Number.isInteger(n) || n <= 0 || n > 1_000_000)) {
      return jsonError("Hızlı tutarlar en fazla 6 tane, tam sayı olmalı.", 400)
    }
    next.vposQuickAmounts = list
  }
  if (next.vposMin <= 0 || next.vposMin > next.vposMax) {
    return jsonError("Kartla yükleme alt sınırı sıfırdan büyük ve üst sınırdan küçük olmalı.", 400)
  }
  if (next.manualTopUpApprovalThreshold > next.manualTopUpMax) {
    return jsonError("Onay sınırı, tek yükleme sınırından büyük olamaz.", 400)
  }
  await setAppSetting(WALLET_SETTINGS_KEY, next, staff.staffId)
  return NextResponse.json({ settings: next })
}
