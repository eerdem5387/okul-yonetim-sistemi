import { prisma } from "@/lib/prisma"
import type { StaffActor } from "@/lib/hr/actor"
import { canManageNotice, visibleNoticesWhere } from "@/lib/comms/access"

/** Gönderimin (batch) kişiye görünen satırları; canManage: geri çekme ve hatırlatma yetkisi */
export async function loadBatchForActor(batchId: string, actor: StaffActor) {
  const rows = await prisma.officialNotice.findMany({
    where: { batchId, deletedAt: null, ...visibleNoticesWhere(actor) },
    include: {
      senderStaff: { select: { id: true, firstName: true, lastName: true, department: true } },
      recipientStaff: { select: { id: true, firstName: true, lastName: true, department: true } },
    },
    orderBy: [{ seenAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
  })
  return { rows, canManage: rows.length > 0 && canManageNotice(actor, rows[0].senderStaff) }
}
