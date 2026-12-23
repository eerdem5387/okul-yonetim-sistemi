import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { ownCategory, validateRandevu, type RandevuDto, type RandevularResponse } from "@/lib/randevularim/rules"
import { HOST_ERROR, getHostAccess, requireRandevuAccess } from "@/lib/randevularim/server"
import { isPastDay } from "@/lib/renewal-appointments/rules"
import { appointmentInclude, toAppointmentDto } from "@/lib/renewal-appointments/server"
import { getRenewalTargetContext } from "@/lib/student-registration-meta"

/** Kişinin kendi randevuları; öğrenci işleri ve sistem yöneticisi herkesinkini görür. */
export async function GET(request: NextRequest) {
  const auth = await requireRandevuAccess(request)
  if (!auth.ok) return auth.response
  const meId = auth.value.staffId
  try {
    const { canAssign, hosts } = await getHostAccess(auth.value)
    const [own, renewals, { renewedStudentIds }] = await Promise.all([
      prisma.staffAppointment.findMany({ where: canAssign ? {} : { hostId: meId } }),
      prisma.renewalAppointment.findMany({
        where: { hostId: canAssign ? { not: null } : meId, student: { leftAt: null } },
        include: appointmentInclude,
      }),
      getRenewalTargetContext(prisma),
    ])
    const appointments: RandevuDto[] = [
      ...own.map((r) => ({
        id: r.id,
        category: r.category,
        hostId: r.hostId,
        hostName: r.hostName,
        studentName: r.studentName,
        grade: r.grade,
        parentName: r.parentName,
        parentPhone: r.parentPhone,
        appointmentAt: r.appointmentAt.toISOString(),
        note: r.note,
        status: r.status,
        createdByName: r.createdByName,
        renewal: null,
      })),
      ...renewals.map((r) => {
        const renewal = toAppointmentDto(r, meId, renewedStudentIds)
        return {
          id: r.id,
          category: "KAYIT" as const,
          hostId: r.hostId!,
          hostName: r.meetWith ?? "",
          studentName: renewal.studentName,
          grade: renewal.grade,
          parentName: r.parentName,
          parentPhone: r.parentPhone,
          appointmentAt: renewal.appointmentAt,
          note: r.note,
          status: r.status,
          createdByName: r.createdByName,
          renewal,
        }
      }),
    ].sort((a, b) => a.appointmentAt.localeCompare(b.appointmentAt))
    return NextResponse.json({ meId, canAssign, hosts, appointments } satisfies RandevularResponse)
  } catch (error) {
    console.error("Error fetching staff appointments:", error)
    return NextResponse.json({ error: "Randevular yüklenemedi" }, { status: 500 })
  }
}

/** Aday, teklif ve veli randevusu. Kayıt yenileme randevusu /api/renewal-appointments ile verilir. */
export async function POST(request: NextRequest) {
  const auth = await requireRandevuAccess(request)
  if (!auth.ok) return auth.response
  try {
    const body = await request.json().catch(() => null)
    const category = ownCategory(body?.category)
    if (!category) return NextResponse.json({ error: "Görüşme türünü seçin" }, { status: 400 })
    const valid = validateRandevu(body)
    if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 })
    if (isPastDay(valid.data.appointmentAt)) return NextResponse.json({ error: "Geçmiş bir güne randevu verilemez, tarihi kontrol edin" }, { status: 400 })
    const host = (await getHostAccess(auth.value)).hosts.find((h) => h.id === body?.hostId)
    if (!host) return NextResponse.json({ error: HOST_ERROR }, { status: 403 })

    const created = await prisma.staffAppointment.create({
      data: {
        ...valid.data,
        category,
        hostId: host.id,
        hostName: host.name,
        createdById: auth.value.staffId,
        createdByName: `${auth.value.firstName} ${auth.value.lastName}`.trim(),
      },
      select: { id: true },
    })
    return NextResponse.json(created, { status: 201 })
  } catch (error) {
    console.error("Error creating staff appointment:", error)
    return NextResponse.json({ error: "Randevu kaydedilemedi" }, { status: 500 })
  }
}
