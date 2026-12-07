import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

/**
 * POST /api/club-groups/import-from-clubs — "Kulüpleri Çek"
 *
 * Kulüp Yönetimi'nde hazırlanan kulüpleri Ders Programı → Kulüp sekmesine taşır.
 * Aktif grubu olmayan her kulüp için:
 *  - kulüp adıyla bir grup açar (aynı adla silinmiş grup varsa onu yeniden açar),
 *  - kulübün tüm üyelerini (ClubSelection) gruba ekler,
 *  - kulübün mevcut haftalık program satırlarını SİLMEDEN gruba bağlar;
 *    satırda öğretmen yoksa kulübün sorumlu öğretmenini yazar.
 * Aktif grubu olan kulüplere dokunmaz (sonradan yapılan düzenlemeler korunur);
 * üyesi ve programı olmayan kulüpleri boş grup oluşmasın diye atlar.
 * Tekrar çalıştırmak güvenlidir.
 */
export async function POST(request: NextRequest) {
  const authGuard = await requireStaffAccess(
    request,
    { module: "schedules", action: "create" },
    { module: "schedules", action: "edit" }
  )
  if (!authGuard.ok) return authGuard.response

  try {
    const clubs = await prisma.club.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        instructorId: true,
        groups: { select: { id: true, name: true, isActive: true } },
        selections: { select: { studentId: true } },
        schedules: { select: { id: true, clubGroupId: true } },
      },
    })

    let created = 0
    let reactivated = 0
    let studentsAdded = 0
    let schedulesLinked = 0
    const alreadyGrouped: string[] = []
    const empty: string[] = []

    for (const club of clubs) {
      if (club.groups.some((g) => g.isActive)) {
        alreadyGrouped.push(club.name)
        continue
      }

      const inactiveGroupIds = new Set(club.groups.filter((g) => !g.isActive).map((g) => g.id))
      const studentIds = [...new Set(club.selections.map((s) => s.studentId))]
      const scheduleIds = club.schedules
        .filter((s) => !s.clubGroupId || inactiveGroupIds.has(s.clubGroupId))
        .map((s) => s.id)

      if (studentIds.length === 0 && scheduleIds.length === 0) {
        empty.push(club.name)
        continue
      }

      const sameNameInactive = club.groups.find((g) => !g.isActive && g.name === club.name)

      await prisma.$transaction(async (tx) => {
        let groupId: string
        if (sameNameInactive) {
          // Eski (silinmiş) grubun öğrenci listesi güncel değil: kulüp üyeleriyle baştan kurulur
          await tx.clubGroupStudent.deleteMany({ where: { clubGroupId: sameNameInactive.id } })
          await tx.clubGroup.update({ where: { id: sameNameInactive.id }, data: { isActive: true } })
          groupId = sameNameInactive.id
          reactivated++
        } else {
          const group = await tx.clubGroup.create({
            data: { clubId: club.id, name: club.name },
            select: { id: true },
          })
          groupId = group.id
          created++
        }

        if (studentIds.length > 0) {
          const res = await tx.clubGroupStudent.createMany({
            data: studentIds.map((studentId) => ({ clubGroupId: groupId, studentId })),
            skipDuplicates: true,
          })
          studentsAdded += res.count
        }

        if (scheduleIds.length > 0) {
          const res = await tx.clubSchedule.updateMany({
            where: { id: { in: scheduleIds } },
            data: { clubGroupId: groupId },
          })
          schedulesLinked += res.count
          if (club.instructorId) {
            await tx.clubSchedule.updateMany({
              where: { id: { in: scheduleIds }, instructorId: null },
              data: { instructorId: club.instructorId },
            })
          }
        }
      })
    }

    const imported = created + reactivated
    const parts = [
      imported > 0
        ? `${imported} kulüp aktarıldı (${studentsAdded} öğrenci, ${schedulesLinked} program saati).`
        : "Aktarılacak yeni kulüp bulunamadı.",
    ]
    if (alreadyGrouped.length > 0) {
      parts.push(`${alreadyGrouped.length} kulüp zaten Ders Programı'nda olduğu için değiştirilmedi.`)
    }
    if (empty.length > 0) {
      parts.push(`Üyesi ve programı olmayan ${empty.length} kulüp atlandı: ${empty.join(", ")}.`)
    }

    return NextResponse.json({
      success: true,
      created,
      reactivated,
      studentsAdded,
      schedulesLinked,
      alreadyGrouped,
      empty,
      message: parts.join(" "),
    })
  } catch (error) {
    console.error("Error importing clubs into schedule groups:", error)
    return NextResponse.json({ error: "Kulüpler aktarılamadı" }, { status: 500 })
  }
}
