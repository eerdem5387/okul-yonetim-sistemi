import { NextRequest, NextResponse } from "next/server"
import { resolveStaffActor } from "@/lib/hr/actor"
import { hasPermission, isSuperAdmin } from "@/lib/permissions"
import { prisma } from "@/lib/prisma"
import { loadEarlyWarning } from "@/lib/students/early-warning"

export const maxDuration = 60

/**
 * Erken uyarı listesi. Yönetici, rehberlik bölümü ve öğrenci yönetimi yetkisi olanlar tüm sınıfları;
 * diğer personel yalnızca rehberliğinden sorumlu olduğu sınıfları görür.
 */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  const all =
    actor.isAdmin ||
    isSuperAdmin(actor.department, actor.staffId) ||
    actor.department === "REHBERLIK" ||
    actor.department === "BAS_REHBERLIK" ||
    (await hasPermission(actor.staffId, actor.department, "students", "edit"))
  let classIds: string[] | null = null
  if (!all) {
    const own = await prisma.class.findMany({
      where: { counselorId: actor.staffId, academicYear: { isActive: true } },
      select: { id: true },
    })
    classIds = own.map((c) => c.id)
    if (!classIds.length) return NextResponse.json({ error: "Rehberliğinden sorumlu olduğunuz sınıf yok" }, { status: 403 })
  }
  return NextResponse.json(await loadEarlyWarning(classIds))
}
