import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { ownCategory, validateRandevu } from "@/lib/randevularim/rules"
import { HOST_ERROR, getHostAccess, requireRandevuAccess } from "@/lib/randevularim/server"
import { APPOINTMENT_STATUSES, canChangeStatus, canEditAppointment, isPastDay } from "@/lib/renewal-appointments/rules"

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
const STALE = "Randevunun durumu değişmiş. Sayfayı yenileyin."

/** `{ status }` sonucu değiştirir; form alanları randevuyu düzenler, erteler ya da başka kişiye aktarır. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRandevuAccess(request)
  if (!auth.ok) return auth.response
  const { id } = await params
  try {
    const body = await request.json().catch(() => null)
    const { canAssign, hosts } = await getHostAccess(auth.value)
    const current = await prisma.staffAppointment.findUnique({ where: { id } })
    // Başkasının randevusunun varlığı da bildirilmez
    if (!current || (!canAssign && current.hostId !== auth.value.staffId)) return fail("Randevu bulunamadı", 404)

    let data: Prisma.StaffAppointmentUpdateInput
    if (body?.status !== undefined) {
      const next = APPOINTMENT_STATUSES.find((s) => s === body.status)
      if (!next) return fail("Geçersiz durum", 400)
      if (!canChangeStatus(current.status, next)) return fail(STALE, 409)
      data = { status: next }
    } else {
      const category = ownCategory(body?.category)
      if (!category) return fail("Görüşme türünü seçin", 400)
      const valid = validateRandevu(body)
      if (!valid.ok) return fail(valid.error, 400)
      if (!canEditAppointment(current.status)) return fail("Sonuçlanmış randevu düzenlenemez", 409)
      const moved = valid.data.appointmentAt.getTime() !== current.appointmentAt.getTime()
      if (moved && isPastDay(valid.data.appointmentAt)) return fail("Geçmiş bir güne randevu verilemez, tarihi kontrol edin", 400)
      if (!moved && current.status === "GELMEDI") return fail("Ertelemek için yeni bir tarih ya da saat girin", 400)
      // Yetkisi sonradan kaldırılan kişinin randevusu, kişi değiştirilmeden de düzenlenebilir
      const host = body?.hostId === current.hostId ? { id: current.hostId, name: current.hostName } : hosts.find((h) => h.id === body?.hostId)
      if (!host) return fail(HOST_ERROR, 403)
      data = { ...valid.data, category, hostId: host.id, hostName: host.name, status: "PLANLANDI" }
    }
    // Arada başkası sonuç girdiyse üzerine yazılmaz
    await prisma.staffAppointment.update({ where: { id, status: current.status }, data })
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(STALE, 409)
    console.error("Error updating staff appointment:", error)
    return fail("Randevu güncellenemedi", 500)
  }
}
