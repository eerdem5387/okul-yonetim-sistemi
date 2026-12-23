import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor } from "@/lib/hr/actor"
import { isCommsManager, nonRecipientDepartments, visibleNoticesWhere } from "@/lib/comms/access"

export const dynamic = "force-dynamic"

/** Yönetim: kişi listesi + her kişinin ileti ve okunmamış sayısı */
export async function GET(request: NextRequest) {
  const actor = await resolveStaffActor(request)
  if (!actor) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  if (!isCommsManager(actor.department)) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 })

  const visible = visibleNoticesWhere(actor)
  const [totals, unread] = await Promise.all([
    prisma.officialNotice.groupBy({ by: ["recipientStaffId"], where: visible, _count: { _all: true }, _max: { createdAt: true } }),
    prisma.officialNotice.groupBy({
      by: ["recipientStaffId"],
      where: { ...visible, seenAt: null, deletedAt: null },
      _count: { _all: true },
    }),
  ])
  const totalMap = new Map(totals.map((t) => [t.recipientStaffId, t]))
  const unreadMap = new Map(unread.map((u) => [u.recipientStaffId, u._count._all]))

  // Görevden ayrılmış (pasif) personelin geçmişi de görülebilir
  const staff = await prisma.staff.findMany({
    where: {
      OR: [
        { isActive: true, id: { not: actor.staffId }, department: { notIn: nonRecipientDepartments(actor.department) } },
        { id: { in: [...totalMap.keys()] } },
      ],
    },
    select: { id: true, firstName: true, lastName: true, department: true, isActive: true },
  })
  const people = staff
    .map((s) => ({
      ...s,
      total: totalMap.get(s.id)?._count._all ?? 0,
      unread: unreadMap.get(s.id) ?? 0,
      lastAt: totalMap.get(s.id)?._max.createdAt ?? null,
    }))
    .sort(
      (a, b) =>
        (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0) ||
        `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "tr")
    )
  return NextResponse.json({ people })
}
