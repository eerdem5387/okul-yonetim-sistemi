import type { StaffDepartment } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { STAFF_DEPARTMENT_LABELS } from "@/lib/hr/constants"
import { formatTrDate, renderTemplate, type AutoValues, type FillValues } from "@/lib/comms/placeholders"

type Person = { firstName: string; lastName: string; department: StaffDepartment; position?: string | null; subject?: string | null }

export const PERSON_SELECT = {
  id: true, firstName: true, lastName: true, department: true, position: true, subject: true,
} as const

const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim()
const title = (p: Person) => p.position?.trim() || STAFF_DEPARTMENT_LABELS[p.department] || ""

export function senderValues(sender: Person, at: Date): AutoValues {
  return { TARIH: formatTrDate(at), GONDEREN_AD_SOYAD: name(sender), GONDEREN_UNVAN: title(sender) }
}

export function recipientValues(p: Person): AutoValues {
  return { ALICI_AD_SOYAD: name(p), GOREV: title(p), BRANS: p.subject?.trim() || "" }
}

/** İstemciden gelen alan değerlerini güvenli biçimde okur */
export function readFills(raw: unknown): FillValues {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw).filter(([, v]) => typeof v === "string").slice(0, 50).map(([k, v]) => [k, (v as string).trim().slice(0, 5000)])
  )
}

/** Velilerin bu sınıftaki öğrencilerine göre kişisel alan değerleri */
export async function parentValuesForClass(classId: string, parentIds: string[]): Promise<Map<string, AutoValues>> {
  const [cls, roster, parents] = await Promise.all([
    prisma.class.findUnique({ where: { id: classId }, select: { name: true } }),
    prisma.classStudent.findMany({
      where: { classId, student: { leftAt: null } },
      select: { student: { select: { id: true, tcNumber: true, firstName: true, lastName: true } } },
    }),
    prisma.parent.findMany({
      where: { id: { in: parentIds } },
      select: { id: true, studentTcNumber: true, students: { select: { studentId: true, parentName: true } } },
    }),
  ])
  const map = new Map<string, AutoValues>()
  for (const p of parents) {
    const linked = new Set(p.students.map((s) => s.studentId))
    const kids = roster.map((r) => r.student).filter((s) => linked.has(s.id) || s.tcNumber === p.studentTcNumber)
    const kidIds = new Set(kids.map((k) => k.id))
    const names = [...new Set(p.students.filter((s) => kidIds.has(s.studentId)).map((s) => s.parentName?.trim()).filter(Boolean))]
    map.set(p.id, {
      // Adı kayıtlı olmayan veliye "Sayın Velimiz" diye hitap edilir
      VELI_AD_SOYAD: names.join(" ve ") || "Velimiz",
      OGRENCI_AD_SOYAD: kids.map(name).join(" ve ") || "öğrencimiz",
      SINIF: cls?.name ?? "",
    })
  }
  return map
}

type AnnouncementLike = { subject: string; body: string; createdAt: Date; senderStaff: Person | null }

/** Sınıf duyurusunu okuyan kişiye göre doldurur; personel alan adlarını görür. */
export function personalizeAnnouncement(a: AnnouncementLike, values: AutoValues | undefined) {
  const auto: AutoValues = {
    VELI_AD_SOYAD: "‹veli adı›", OGRENCI_AD_SOYAD: "‹öğrenci adı›", SINIF: "‹sınıf›",
    ...values,
    ...(a.senderStaff ? senderValues(a.senderStaff, a.createdAt) : {}),
  }
  return { subject: renderTemplate(a.subject, "class", auto), body: renderTemplate(a.body, "class", auto) }
}
