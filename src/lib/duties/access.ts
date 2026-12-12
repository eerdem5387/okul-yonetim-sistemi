import type { NextRequest } from "next/server"
import { resolveStaffActor, type StaffActor } from "@/lib/hr/actor"
import { hasPermission, isSuperAdmin } from "@/lib/permissions"

/**
 * Sorumluluk panosu erişimi: kişi kendi panosunu her zaman görür; başkasınınkini İK yöneticisi
 * (müdür, müdür yardımcısı, sistem yöneticisi) ya da "Sorumluluk Takibi" yetkisi olan görür.
 */
export async function canViewStaffDuties(actor: StaffActor, staffId: string): Promise<boolean> {
  if (actor.staffId === staffId) return true
  if (actor.isAdmin || isSuperAdmin(actor.department, actor.staffId)) return true
  return hasPermission(actor.staffId, actor.department, "duties", "view")
}

/** Kural ayarlarını düzenleme */
export async function resolveDutyEditor(request: NextRequest): Promise<StaffActor | null> {
  const actor = await resolveStaffActor(request)
  if (!actor) return null
  if (actor.isAdmin || isSuperAdmin(actor.department, actor.staffId)) return actor
  return (await hasPermission(actor.staffId, actor.department, "duties", "edit")) ? actor : null
}
