import type { Prisma, StaffDepartment } from "@prisma/client"
import { prisma } from "@/lib/prisma"

/** Mesaj/ileti metin sınırları */
export const COMMS_LIMITS = {
  subject: 200,
  body: 10_000,
  message: 4_000,
  note: 1_000,
} as const

/**
 * Hiyerarşi: Kurucu > Müdür > Rehberlik = Öğrenci İşleri > Öğretmen (ve diğer personel).
 * Sistem yöneticisi teknik hesaptır: gönderimlerde kurucu gibi davranır, alıcı listesinde yer almaz.
 */
const MANAGEMENT: StaffDepartment[] = ["KURUCU", "MUDUR", "SUPER_ADMIN"]

type Who = { staffId: string; department: StaffDepartment }

/** Kurucu / Müdür / Sistem yöneticisi */
export function isCommsManager(department: StaffDepartment): boolean {
  return MANAGEMENT.includes(department)
}

/** Tüm iletileri kısıtsız görür ve yönetir */
function seesEverything(department: StaffDepartment): boolean {
  return department === "KURUCU" || department === "SUPER_ADMIN"
}

export function isRequestApprover(department: StaffDepartment): boolean {
  return isCommsManager(department)
}

/** Kurucu hariç herkes talep açabilir */
export function canCreateRequest(department: StaffDepartment): boolean {
  return department !== "KURUCU"
}

/**
 * Kişinin karara bağlayabileceği talepler. Yönetimden (müdür) gelen talep yalnızca kurucuya gider.
 * Onay yetkisi yoksa null.
 */
export function decidableRequestsWhere(department: StaffDepartment): Prisma.StaffCommsRequestWhereInput | null {
  if (department === "KURUCU") return {}
  if (isRequestApprover(department)) return { requesterStaff: { department: { notIn: MANAGEMENT } } }
  return null
}

/** Yeni talebin bildirimi kimlere gider */
export function requestApproverDepartments(requester: StaffDepartment): StaffDepartment[] {
  return isCommsManager(requester) ? ["KURUCU"] : MANAGEMENT
}

/**
 * Gönderim takibinde görülebilen kayıtlar. Kurucu her şeyi görür; müdür kendi gönderdiklerini ve
 * personele gidenleri görür (kurucunun ya da başka müdürün bir müdüre gönderdiğini görmez).
 */
export function visibleNoticesWhere(actor: Who): Prisma.OfficialNoticeWhereInput {
  if (seesEverything(actor.department)) return {}
  if (isCommsManager(actor.department)) {
    return { OR: [{ senderStaffId: actor.staffId }, { recipientStaff: { department: { notIn: MANAGEMENT } } }] }
  }
  return { senderStaffId: actor.staffId }
}

/** Geri çekme ve hatırlatma: gönderen veya hiyerarşide gönderenin üstündeki kişi */
export function canManageNotice(actor: Who, sender: { id: string; department: StaffDepartment }): boolean {
  if (sender.id === actor.staffId || seesEverything(actor.department)) return true
  return isCommsManager(actor.department) && !isCommsManager(sender.department)
}

export function isGuidanceDepartment(department: StaffDepartment): boolean {
  return department === "REHBERLIK" || department === "BAS_REHBERLIK"
}

/** Şablon yönetimi: yönetim (Kurucu/Müdür) + sistem yöneticisi */
export function canManageTemplates(department: StaffDepartment): boolean {
  return isCommsManager(department)
}

export function canCreateClassGroup(department: StaffDepartment): boolean {
  return isCommsManager(department)
}

/** Sistem yöneticisi / Kurucu / Müdür — ileti geri çekme, duyuru, sohbet, grup silme */
export function canDeleteComms(department: StaffDepartment): boolean {
  return isCommsManager(department)
}

/** Grup ayarları (veli yazma izni, üyeler, ad): yönetim veya grubun rehberi */
export function canManageGroup(
  group: { counselorStaffId: string | null; createdByStaffId?: string | null },
  actor: { staffId: string; department: StaffDepartment }
): boolean {
  return isCommsManager(actor.department) || group.counselorStaffId === actor.staffId
}

/** İhtar / talimat / idari duyuru gönderme: yalnızca Kurucu ve Müdür (+ sistem yöneticisi) */
export function canSendOfficialNotice(department: StaffDepartment): boolean {
  return isCommsManager(department)
}

/** Sınıf duyurusu (velilere): Kurucu/Müdür + rehberlik */
export function canSendClassAnnouncement(department: StaffDepartment): boolean {
  return isGuidanceDepartment(department) || canSendOfficialNotice(department)
}

/** Gönderenin ileti yollayamayacağı birimler: müdür, üstü olan kurucuya göndermez */
export function nonRecipientDepartments(sender: StaffDepartment): StaffDepartment[] {
  return sender === "MUDUR" ? ["KURUCU", "SUPER_ADMIN"] : ["SUPER_ADMIN"]
}

export async function listActiveStaffIds(): Promise<string[]> {
  const rows = await prisma.staff.findMany({
    where: { isActive: true },
    select: { id: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  })
  return rows.map((r) => r.id)
}

export type OfficialRecipient = {
  id: string
  firstName: string
  lastName: string
  department: StaffDepartment
  subject: string | null
  position: string | null
}

/** Resmi ileti alıcıları: gönderenin kendisi ve üstü dışında tüm aktif personel (diğer müdürler dahil) */
export async function listOfficialNoticeRecipients(sender: Who): Promise<OfficialRecipient[]> {
  return prisma.staff.findMany({
    where: {
      isActive: true,
      id: { not: sender.staffId },
      department: { notIn: nonRecipientDepartments(sender.department) },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      department: true,
      subject: true,
      position: true,
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  })
}

/** Sınıf grubuna eklenebilecek personel: tüm birimler (sistem yöneticisi hariç) */
export const GROUP_STAFF_WHERE = {
  isActive: true,
  department: { not: "SUPER_ADMIN" },
} satisfies Prisma.StaffWhereInput

export function clampText(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max)
}
