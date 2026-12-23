import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { notifyHost, zamanMetni } from "@/lib/randevularim/notify"
import { CLEARED_RESULT, NEXT_EXISTS, UNDO_HAS_NEXT, actorName, resultData } from "@/lib/randevularim/result"
import { HOST_ERROR, getRenewalHosts } from "@/lib/randevularim/server"
import { canChangeStatus, canEditAppointment, canSetResult, isPastDay, validateAppointment, validateResult } from "@/lib/renewal-appointments/rules"
import { OPEN_APPOINTMENT_ERROR, hasOtherOpenAppointment, resolveHost } from "@/lib/renewal-appointments/server"

const fail = (error: string, status: number) => ({ error, status })
const STALE = "Randevunun durumu değişmiş. Sayfayı yenileyin."

/**
 * `{ status, resultNote, followUp }` sonucu girer (isteğe bağlı devam görüşmesiyle), `{ status: "PLANLANDI" }`
 * sonucu geri alır; form alanları randevuyu düzenler.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffAccess(request, { module: "registrations", action: "edit" }, { module: "randevularim", action: "view" })
  if (!auth.ok) return auth.response
  const actor = auth.value
  const { id } = await params
  try {
    const body = await request.json().catch(() => null)
    const hosts = await getRenewalHosts(request, actor)
    /** İşlem tamamlanınca gönderilecek bildirimler */
    const notices: [hostId: string | null, title: string, message: string][] = []
    const failure = await prisma.$transaction(async (tx) => {
      const found = await tx.renewalAppointment.findUnique({ where: { id }, select: { studentId: true, periodLabel: true } })
      if (!found) return fail("Randevu bulunamadı", 404)
      // Kilit alındıktan sonra güncel durum okunur
      const otherOpen = await hasOtherOpenAppointment(tx, { ...found, exceptId: id })
      const current = await tx.renewalAppointment.findUniqueOrThrow({ where: { id }, include: { student: { select: { firstName: true, lastName: true } } } })
      const name = `${current.student.firstName} ${current.student.lastName}`

      let data: Prisma.RenewalAppointmentUpdateInput
      if (body?.status === "PLANLANDI") {
        if (!canChangeStatus(current.status, "PLANLANDI")) return fail(STALE, 409)
        if (await tx.renewalAppointment.count({ where: { previousId: id, status: { not: "IPTAL" } } })) return fail(UNDO_HAS_NEXT, 409)
        data = CLEARED_RESULT
      } else if (body?.status !== undefined) {
        const valid = validateResult(body)
        if (!valid.ok) return fail(valid.error, 400)
        const { status, followUpAt } = valid.data
        if (!canSetResult(current.status, status)) return fail(STALE, 409)
        data = resultData(valid.data, actor)
        if (status === "IPTAL" && current.status === "PLANLANDI")
          notices.push([current.hostId, "Randevu iptal edildi", `${zamanMetni(current.appointmentAt)} · ${name}${valid.data.resultNote ? `: ${valid.data.resultNote}` : ""}`])
        if (followUpAt) {
          if (otherOpen) return fail(OPEN_APPOINTMENT_ERROR, 409)
          if (await tx.renewalAppointment.count({ where: { previousId: id, status: { not: "IPTAL" } } })) return fail(NEXT_EXISTS, 409)
          await tx.renewalAppointment.create({
            data: {
              ...found,
              parentRelation: current.parentRelation,
              parentName: current.parentName,
              parentPhone: current.parentPhone,
              meetWith: current.meetWith,
              hostId: current.hostId,
              appointmentAt: followUpAt,
              previousId: id,
              createdById: actor.staffId,
              createdByName: actorName(actor),
            },
          })
          notices.push([current.hostId, "Yeni randevu", `${zamanMetni(followUpAt)} · ${name} (devam görüşmesi)`])
        }
      } else {
        const valid = validateAppointment(body)
        if (!valid.ok) return fail(valid.error, 400)
        if (!canEditAppointment(current.status)) return fail("Sonuçlanmış randevu düzenlenemez", 409)
        const at = valid.data.appointmentAt
        const moved = at.getTime() !== current.appointmentAt.getTime()
        if (moved && isPastDay(at)) return fail("Geçmiş bir güne randevu verilemez, tarihi kontrol edin", 400)
        if (!moved && current.status === "GELMEDI") return fail("Ertelemek için yeni bir tarih ya da saat girin", 400)
        const host = resolveHost(body, valid.data.meetWith, hosts, current)
        if (!host) return fail(HOST_ERROR, 403)
        data = { ...valid.data, ...host, ...CLEARED_RESULT }
        if (host.hostId !== current.hostId) {
          notices.push([host.hostId, "Yeni randevu", `${zamanMetni(at)} · ${name} (Kayıt Yenileme)`])
          notices.push([current.hostId, "Randevu başka kişiye aktarıldı", `${zamanMetni(current.appointmentAt)} · ${name}`])
        } else if (moved) notices.push([host.hostId, "Randevu saati değişti", `${zamanMetni(at)} · ${name}`])
      }
      if (data.status === "PLANLANDI" && otherOpen) return fail(OPEN_APPOINTMENT_ERROR, 409)
      await tx.renewalAppointment.update({ where: { id }, data })
      return null
    })
    if (failure) return NextResponse.json({ error: failure.error }, { status: failure.status })
    for (const [hostId, title, message] of notices) notifyHost(hostId, actor.staffId, title, message)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error updating renewal appointment:", error)
    return NextResponse.json({ error: "Randevu güncellenemedi" }, { status: 500 })
  }
}
