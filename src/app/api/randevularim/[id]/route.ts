import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { notifyHost, zamanMetni } from "@/lib/randevularim/notify"
import { CLEARED_RESULT, NEXT_EXISTS, UNDO_HAS_NEXT, actorName, resultData, syncParentMeeting } from "@/lib/randevularim/result"
import { ownCategory, validateRandevu } from "@/lib/randevularim/rules"
import { HOST_ERROR, STUDENT_ERROR, getHostAccess, isValidStudent, requireRandevuAccess } from "@/lib/randevularim/server"
import { canChangeStatus, canEditAppointment, canSetResult, isPastDay, validateResult } from "@/lib/renewal-appointments/rules"

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
const STALE = "Randevunun durumu değişmiş. Sayfayı yenileyin."

/**
 * `{ status, resultNote, followUp }` sonucu girer (isteğe bağlı devam görüşmesiyle), `{ status: "PLANLANDI" }`
 * sonucu geri alır; form alanları randevuyu düzenler ya da başka kişiye aktarır.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRandevuAccess(request)
  if (!auth.ok) return auth.response
  const actor = auth.value
  const { id } = await params
  try {
    const body = await request.json().catch(() => null)
    const { canAssign, hosts } = await getHostAccess(actor)
    const current = await prisma.staffAppointment.findUnique({ where: { id } })
    // Başkasının randevusunun varlığı da bildirilmez
    if (!current || (!canAssign && current.hostId !== actor.staffId)) return fail("Randevu bulunamadı", 404)
    // Arada başkası işlem yaptıysa üzerine yazılmaz
    const where = { id, updatedAt: current.updatedAt }
    const next = { previousId: id, status: { not: "IPTAL" as const } }

    if (body?.status === "PLANLANDI") {
      if (!canChangeStatus(current.status, "PLANLANDI")) return fail(STALE, 409)
      if (await prisma.staffAppointment.count({ where: next })) return fail(UNDO_HAS_NEXT, 409)
      await prisma.$transaction(async (tx) => syncParentMeeting(tx, await tx.staffAppointment.update({ where, data: CLEARED_RESULT })))
      return NextResponse.json({ success: true })
    }

    if (body?.status !== undefined) {
      const valid = validateResult(body)
      if (!valid.ok) return fail(valid.error, 400)
      const { status, followUpAt } = valid.data
      if (!canSetResult(current.status, status)) return fail(STALE, 409)
      if (followUpAt && (await prisma.staffAppointment.count({ where: next }))) return fail(NEXT_EXISTS, 409)
      await prisma.$transaction(async (tx) => {
        await syncParentMeeting(tx, await tx.staffAppointment.update({ where, data: resultData(valid.data, actor) }))
        if (!followUpAt) return
        const { category, hostId, hostName, studentId, studentName, grade, parentName, parentPhone } = current
        await tx.staffAppointment.create({
          data: {
            category, hostId, hostName, studentId, studentName, grade, parentName, parentPhone,
            appointmentAt: followUpAt,
            previousId: id,
            createdById: actor.staffId,
            createdByName: actorName(actor),
          },
        })
      })
      if (status === "IPTAL" && current.status === "PLANLANDI")
        notifyHost(current.hostId, actor.staffId, "Randevu iptal edildi", `${zamanMetni(current.appointmentAt)} · ${current.studentName}${valid.data.resultNote ? `: ${valid.data.resultNote}` : ""}`)
      if (followUpAt) notifyHost(current.hostId, actor.staffId, "Yeni randevu", `${zamanMetni(followUpAt)} · ${current.studentName} (devam görüşmesi)`)
      return NextResponse.json({ success: true })
    }

    const category = ownCategory(body?.category)
    if (!category) return fail("Görüşme türünü seçin", 400)
    const valid = validateRandevu(body)
    if (!valid.ok) return fail(valid.error, 400)
    if (!canEditAppointment(current.status)) return fail("Sonuçlanmış randevu düzenlenemez", 409)
    const at = valid.data.appointmentAt
    const moved = at.getTime() !== current.appointmentAt.getTime()
    if (moved && isPastDay(at)) return fail("Geçmiş bir güne randevu verilemez, tarihi kontrol edin", 400)
    if (!moved && current.status === "GELMEDI") return fail("Ertelemek için yeni bir tarih ya da saat girin", 400)
    if (!(await isValidStudent(category, valid.data.studentId))) return fail(STUDENT_ERROR, 400)
    // Yetkisi sonradan kaldırılan kişinin randevusu, kişi değiştirilmeden de düzenlenebilir
    const host = body?.hostId === current.hostId ? { id: current.hostId, name: current.hostName } : hosts.find((h) => h.id === body?.hostId)
    if (!host) return fail(HOST_ERROR, 403)
    await prisma.staffAppointment.update({ where, data: { ...valid.data, category, hostId: host.id, hostName: host.name, ...CLEARED_RESULT } })

    const summary = `${zamanMetni(at)} · ${valid.data.studentName}`
    if (host.id !== current.hostId) {
      notifyHost(host.id, actor.staffId, "Yeni randevu", summary)
      notifyHost(current.hostId, actor.staffId, "Randevu başka kişiye aktarıldı", `${zamanMetni(current.appointmentAt)} · ${current.studentName}`)
    } else if (moved) notifyHost(host.id, actor.staffId, "Randevu saati değişti", summary)
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(STALE, 409)
    console.error("Error updating staff appointment:", error)
    return fail("Randevu güncellenemedi", 500)
  }
}
