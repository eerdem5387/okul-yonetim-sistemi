import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { RANDEVU_CATEGORY_LABELS, ownCategory, validateRandevu, type RandevuDto, type RandevularResponse } from "@/lib/randevularim/rules"
import { HOST_ERROR, STUDENT_ERROR, getHostAccess, isValidStudent, requireRandevuAccess } from "@/lib/randevularim/server"
import { notifyHost, zamanMetni } from "@/lib/randevularim/notify"
import { isPastDay, resultLinker } from "@/lib/renewal-appointments/rules"
import { appointmentInclude, toAppointmentDto } from "@/lib/renewal-appointments/server"
import { getRenewalTargetContext } from "@/lib/student-registration-meta"

/** Kişinin kendi randevuları; öğrenci işleri ve sistem yöneticisi herkesinkini görür. */
export async function GET(request: NextRequest) {
  const auth = await requireRandevuAccess(request)
  if (!auth.ok) return auth.response
  const meId = auth.value.staffId
  try {
    const { canAssign, hosts } = await getHostAccess(auth.value)
    const { target, renewedStudentIds } = await getRenewalTargetContext(prisma)
    const [own, renewals] = await Promise.all([
      prisma.staffAppointment.findMany({ where: canAssign ? {} : { hostId: meId } }),
      prisma.renewalAppointment.findMany({
        where: {
          student: { leftAt: null },
          // Görüşecek kişisi seçilmemiş randevular da görünür ki atanabilsin
          ...(canAssign ? { OR: [{ hostId: { not: null } }, { periodLabel: target?.label ?? "" }] } : { hostId: meId }),
        },
        include: appointmentInclude,
      }),
    ])
    const ownResult = resultLinker(own)
    const renewalResult = resultLinker(renewals)
    const appointments: RandevuDto[] = [
      ...own.map((r) => ({
        ...ownResult(r),
        id: r.id,
        category: r.category,
        hostId: r.hostId,
        hostName: r.hostName,
        studentId: r.studentId,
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
        const renewal = toAppointmentDto(r, meId, renewedStudentIds, renewalResult(r))
        return {
          ...renewalResult(r),
          id: r.id,
          category: "KAYIT" as const,
          hostId: r.hostId ?? "",
          hostName: r.meetWith ?? "",
          studentId: r.studentId,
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

    if (!(await isValidStudent(category, valid.data.studentId))) return NextResponse.json({ error: STUDENT_ERROR }, { status: 400 })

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
    notifyHost(host.id, auth.value.staffId, "Yeni randevu", `${zamanMetni(valid.data.appointmentAt)} · ${valid.data.studentName} (${RANDEVU_CATEGORY_LABELS[category]})`)
    return NextResponse.json(created, { status: 201 })
  } catch (error) {
    console.error("Error creating staff appointment:", error)
    return NextResponse.json({ error: "Randevu kaydedilemedi" }, { status: 500 })
  }
}
