import { del } from "@vercel/blob"
import { prisma } from "@/lib/prisma"
import { sanitizeAttachmentUrl } from "@/lib/comms/groups"

/** Sohbet ekini depodan siler; hata asıl işlemi bozmaz. */
export async function deleteCommsFiles(urls: Array<string | null>) {
  // Yalnızca sohbet yüklemeleri; başka mesajın kullandığı dosya silinmez
  const mine = urls.filter(
    (u): u is string => Boolean(u && sanitizeAttachmentUrl(u) && new URL(u).pathname.startsWith("/comms/"))
  )
  if (!mine.length) return
  try {
    const used = await prisma.classGroupMessage.findMany({
      where: { attachmentUrl: { in: mine } },
      select: { attachmentUrl: true },
    })
    const keep = new Set(used.map((m) => m.attachmentUrl))
    const own = mine.filter((u) => !keep.has(u))
    if (!own.length) return
    await del(own)
  } catch (error) {
    console.error("[comms] Ek silinemedi:", error)
  }
}

const common = (key: string) => [
  prisma.commsBlock.deleteMany({ where: { OR: [{ blockerKey: key }, { blockedKey: key }] } }),
  prisma.commsReport.updateMany({ where: { reporterKey: key }, data: { reporterName: "Kapatılmış hesap" } }),
  prisma.commsReport.deleteMany({ where: { senderKey: key, resolvedAt: { not: null } } }),
]

/**
 * Veli hesabı: mesajlar, ekler, kişi bilgileri, cihazlar ve grup üyelikleri silinir.
 * Kimliksiz satır kalır; yoksa öğrenci TC'siyle giriş hesabı kendiliğinden yeniden açardı.
 */
export async function eraseParentAccount(parentId: string, lockedPassword: string) {
  const files = await prisma.classGroupMessage.findMany({
    where: { senderParentId: parentId, attachmentUrl: { not: null } },
    select: { attachmentUrl: true },
  })
  await prisma.$transaction([
    prisma.classGroupMessage.deleteMany({ where: { senderParentId: parentId } }),
    prisma.classGroupMember.deleteMany({ where: { parentId } }),
    prisma.classGroupRead.deleteMany({ where: { parentId } }),
    prisma.classAnnouncementAck.deleteMany({ where: { parentId } }),
    prisma.parentPushDevice.deleteMany({ where: { parentId } }),
    prisma.parentStudent.deleteMany({ where: { parentId } }),
    ...common(`parent:${parentId}`),
    prisma.parent.update({
      where: { id: parentId },
      data: { isActive: false, password: lockedPassword, mustChangePassword: false, lastLoginAt: null },
    }),
  ])
  await deleteCommsFiles(files.map((f) => f.attachmentUrl))
}

/**
 * Personel hesabı: giriş, cihaz, bildirim ve sohbet kimliği silinir.
 * Özlük ve okul kayıtları (resmi iletiler dahil) mevzuat gereği kalır.
 */
export async function eraseStaffAccount(staffId: string, lockedPassword: string) {
  await prisma.$transaction([
    prisma.classGroupMessage.updateMany({ where: { senderStaffId: staffId }, data: { senderStaffId: null } }),
    prisma.classGroupMember.deleteMany({ where: { staffId } }),
    prisma.classGroupRead.deleteMany({ where: { staffId } }),
    prisma.staffPushDevice.deleteMany({ where: { staffId } }),
    prisma.notification.deleteMany({ where: { targetUserId: staffId } }),
    ...common(`staff:${staffId}`),
    prisma.staff.update({
      where: { id: staffId },
      data: { isActive: false, password: lockedPassword, mustChangePassword: false, lastLoginAt: null },
    }),
  ])
}
