import { NextResponse, type NextRequest } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { getEffectivePermissionKeys, isSuperAdmin } from "@/lib/permissions"
import { prisma } from "@/lib/prisma"
import { jsonError } from "@/lib/wallet/http"
import { getWalletSettingsRaw } from "@/lib/wallet/settings"
import { vposConfig } from "@/lib/wallet/vpos/config"

const MODULES = ["wallet", "wallet_pos", "wallet_products", "wallet_reports"] as const

/** Ekranların hangi düğmeleri göstereceği: yetkiler, modül açık mı, ayarlar, satış alanları */
export async function GET(request: NextRequest) {
  const staff = await resolveStaffActor(request)
  if (!staff) return jsonError("Oturum geçersiz.", 401)
  const keys = new Set(await getEffectivePermissionKeys(staff.staffId, staff.department))
  const superAdmin = isSuperAdmin(staff.department, staff.staffId)
  if (!MODULES.some((m) => [...keys].some((k) => k.startsWith(`${m}.`)))) {
    return jsonError("Bu modüle erişiminiz yok.", 403)
  }
  const [settings, salePoints, pendingApprovals] = await Promise.all([
    getWalletSettingsRaw(),
    prisma.salePoint.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true, isActive: true } }),
    keys.has("wallet.approve") ? prisma.topUp.count({ where: { status: "AWAITING_APPROVAL" } }) : Promise.resolve(0),
  ])
  return NextResponse.json({
    staffId: staff.staffId,
    superAdmin,
    canEditSettings: superAdmin || staff.department === "KURUCU",
    permissions: [...keys].filter((k) => MODULES.some((m) => k.startsWith(`${m}.`))),
    settings,
    salePoints,
    pendingApprovals,
    // Banka bilgileri tanımlı değilse kartla yükleme kapalı; bakiye yalnızca elle (öğrenci işleri) yüklenir
    vposConfigured: vposConfig() !== null,
  })
}
