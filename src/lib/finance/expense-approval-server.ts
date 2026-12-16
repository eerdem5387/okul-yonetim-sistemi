import type { StaffDepartment } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { approvalSlotFor, type ApprovalSlot } from "@/lib/finance/expense-approval"

/**
 * Kişiye özel onay yetkisi.
 *
 * Kurucu ve müdür rolü varsayılan olarak harcama talebini onaylar. Yetkilendirme
 * ekranında kişinin `finance.approve` yetkisi kapatılmışsa (granted=false) talepleri
 * yalnızca görüntüler: onay, ret ve düzenleme yapamaz, "onayınız bekleniyor"
 * bildirimi almaz.
 */
export async function isExpenseApprovalRevoked(staffId: string): Promise<boolean> {
  const row = await prisma.staffPermission.findUnique({
    where: { staffId_module_action: { staffId, module: "finance", action: "approve" } },
    select: { granted: true },
  })
  return row?.granted === false
}

/** Oturumdaki personelin onay rolü; salt görüntüleyen ya da yetkisiz ise null. */
export async function resolveApprovalSlot(actor: {
  staffId: string
  department: StaffDepartment | string
}): Promise<ApprovalSlot | null> {
  const slot = approvalSlotFor(actor.department)
  if (!slot) return null
  return (await isExpenseApprovalRevoked(actor.staffId)) ? null : slot
}

/** Verilen personelden onay yetkisi kapatılmış olanlar. */
export async function expenseViewOnlyStaffIds(staffIds: string[]): Promise<Set<string>> {
  if (staffIds.length === 0) return new Set()
  const rows = await prisma.staffPermission.findMany({
    where: { staffId: { in: staffIds }, module: "finance", action: "approve", granted: false },
    select: { staffId: true },
  })
  return new Set(rows.map((r) => r.staffId))
}
