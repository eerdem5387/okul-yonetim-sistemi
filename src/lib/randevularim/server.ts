import type { NextRequest } from "next/server"
import { forbiddenResponse, requireStaff, type GuardResult } from "@/lib/auth/api-guard"
import { STAFF_DEPARTMENT_LABELS } from "@/lib/hr/constants"
import type { StaffActor } from "@/lib/hr/actor"
import { hasPermission, isSuperAdmin } from "@/lib/permissions"
import { prisma } from "@/lib/prisma"
import type { AppointmentHost } from "@/lib/renewal-appointments/rules"
import { RANDEVU_MODULE } from "./rules"

/**
 * Yalnızca yetkilendirilen personel (ve sistem yöneticisi) girer. Ana menü rollerine modülü açan
 * requireStaffAccess bilerek kullanılmaz: müdür ya da rehber de olsa yetki satırı gerekir.
 */
export async function requireRandevuAccess(request: NextRequest): Promise<GuardResult<StaffActor>> {
  const auth = await requireStaff(request)
  if (!auth.ok) return auth
  const { staffId, department } = auth.value
  if (await hasPermission(staffId, department, RANDEVU_MODULE, "view")) return auth
  return { ok: false, response: forbiddenResponse("Randevularım modülü için yetkiniz yok.") }
}

/** Başkaları adına randevu oluşturanlar: yetkilendirilmiş öğrenci işleri ve sistem yöneticisi */
const isSecretary = (actor: StaffActor) => actor.department === "OGRENCI_ISLERI" || isSuperAdmin(actor.department, actor.staffId)

export type HostAccess = { canAssign: boolean; hosts: AppointmentHost[] }

/** Kişinin kimler adına randevu oluşturabileceği. Modül yetkisi yoksa boş döner. */
export async function getHostAccess(actor: StaffActor): Promise<HostAccess> {
  if (!(await hasPermission(actor.staffId, actor.department, RANDEVU_MODULE, "view"))) return { canAssign: false, hosts: [] }
  const canAssign = isSecretary(actor)
  const rows = await prisma.staff.findMany({
    where: {
      isActive: true,
      // Öğrenci işleri randevu sahibi değil, randevuyu veren taraftır
      department: { notIn: ["SUPER_ADMIN", "OGRENCI_ISLERI"] },
      permissions: { some: { module: RANDEVU_MODULE, granted: true } },
      ...(canAssign ? {} : { id: actor.staffId }),
    },
    select: { id: true, firstName: true, lastName: true, department: true },
  })
  return {
    canAssign,
    hosts: rows
      .map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`.trim(), department: STAFF_DEPARTMENT_LABELS[s.department] }))
      .sort((a, b) => a.name.localeCompare(b.name, "tr")),
  }
}

export const HOST_ERROR = "Bu kişi adına randevu oluşturamazsınız. Görüşecek kişiyi yeniden seçin."
