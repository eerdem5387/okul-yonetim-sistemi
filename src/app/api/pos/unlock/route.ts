import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { hasPermission, isSuperAdmin } from "@/lib/permissions"
import { jsonError, posGuard, readJson } from "@/lib/wallet/http"

/**
 * Kasa modundan çıkış: bir yöneticinin oturumu (sistem yöneticisi, kurucu veya cüzdan onay yetkisi)
 * istenir. unpair=true ise bilgisayarın eşleştirmesi de kaldırılır (cihaz anahtarı geçersiz olur).
 */
export async function POST(request: NextRequest) {
  const guard = await posGuard(request)
  if (!guard.ok) return guard.response
  const staff = await resolveStaffActor(request)
  if (!staff) return jsonError("Yönetici girişi gerekli.", 401)
  const allowed =
    isSuperAdmin(staff.department, staff.staffId) ||
    staff.department === "KURUCU" ||
    (await hasPermission(staff.staffId, staff.department, "wallet", "approve"))
  if (!allowed) return jsonError("Kasa modundan çıkmak için yönetici yetkisi gerekir.", 403)
  const body = await readJson<{ unpair: boolean }>(request)
  if (body.unpair === true) {
    await prisma.terminal.update({ where: { id: guard.terminal.id }, data: { deviceKeyHash: null } })
  }
  return NextResponse.json({ ok: true, unpaired: body.unpair === true })
}
