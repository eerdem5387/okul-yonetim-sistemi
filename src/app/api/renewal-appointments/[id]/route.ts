import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { HOST_ERROR, getRenewalHosts } from "@/lib/randevularim/server"
import { APPOINTMENT_STATUSES, canChangeStatus, canEditAppointment, isPastDay, validateAppointment } from "@/lib/renewal-appointments/rules"
import { OPEN_APPOINTMENT_ERROR, hasOtherOpenAppointment, resolveHost } from "@/lib/renewal-appointments/server"

const fail = (error: string, status: number) => ({ error, status })

/** `{ status }` sonucu değiştirir; form alanları randevuyu düzenler ya da erteler. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffAccess(request, { module: "registrations", action: "edit" }, { module: "randevularim", action: "view" })
  if (!auth.ok) return auth.response
  const { id } = await params
  try {
    const body = await request.json().catch(() => null)
    const hosts = await getRenewalHosts(request, auth.value)
    const failure = await prisma.$transaction(async (tx) => {
      const found = await tx.renewalAppointment.findUnique({ where: { id }, select: { studentId: true, periodLabel: true } })
      if (!found) return fail("Randevu bulunamadı", 404)
      // Kilit alındıktan sonra güncel durum okunur
      const otherOpen = await hasOtherOpenAppointment(tx, { ...found, exceptId: id })
      const current = await tx.renewalAppointment.findUniqueOrThrow({ where: { id }, select: { status: true, appointmentAt: true, hostId: true, meetWith: true } })

      let data: Prisma.RenewalAppointmentUpdateInput
      if (body?.status !== undefined) {
        const next = APPOINTMENT_STATUSES.find((s) => s === body.status)
        if (!next) return fail("Geçersiz durum", 400)
        if (!canChangeStatus(current.status, next)) return fail("Randevunun durumu değişmiş. Sayfayı yenileyin.", 409)
        data = { status: next }
      } else {
        const valid = validateAppointment(body)
        if (!valid.ok) return fail(valid.error, 400)
        if (!canEditAppointment(current.status)) return fail("Sonuçlanmış randevu düzenlenemez", 409)
        const moved = valid.data.appointmentAt.getTime() !== current.appointmentAt.getTime()
        if (moved && isPastDay(valid.data.appointmentAt)) return fail("Geçmiş bir güne randevu verilemez, tarihi kontrol edin", 400)
        if (!moved && current.status === "GELMEDI") return fail("Ertelemek için yeni bir tarih ya da saat girin", 400)
        const host = resolveHost(body, valid.data.meetWith, hosts, current)
        if (!host) return fail(HOST_ERROR, 403)
        data = { ...valid.data, ...host, status: "PLANLANDI" }
      }
      if (data.status === "PLANLANDI" && otherOpen) return fail(OPEN_APPOINTMENT_ERROR, 409)
      await tx.renewalAppointment.update({ where: { id }, data })
      return null
    })
    if (failure) return NextResponse.json({ error: failure.error }, { status: failure.status })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error updating renewal appointment:", error)
    return NextResponse.json({ error: "Randevu güncellenemedi" }, { status: 500 })
  }
}
