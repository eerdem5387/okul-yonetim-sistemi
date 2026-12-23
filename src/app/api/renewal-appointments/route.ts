import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { HOST_ERROR, getRenewalHosts } from "@/lib/randevularim/server"
import { notifyHost, zamanMetni } from "@/lib/randevularim/notify"
import { isPastDay, resultLinker, validateAppointment, type AppointmentsResponse, type WaitingStudentDto } from "@/lib/renewal-appointments/rules"
import { OPEN_APPOINTMENT_ERROR, appointmentInclude, hasOtherOpenAppointment, resolveHost, toAppointmentDto } from "@/lib/renewal-appointments/server"
import { parseStudentGradeLevel } from "@/lib/student-grade-level"
import { getRenewalTargetContext } from "@/lib/student-registration-meta"

/** 12. sınıflar mezun olacağı için kayıt yenilemez */
const canRenew = (grade: string) => {
  const level = parseStudentGradeLevel(grade)
  return level != null && level < 12
}

/** Açık yenileme döneminin randevuları ve randevu bekleyen öğrenciler */
export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "registrations", action: "view" }, { module: "randevularim", action: "view" })
  if (!auth.ok) return auth.response
  try {
    const { target, renewedStudentIds, futureYearOnlyNewRegistrationStudentIds } = await getRenewalTargetContext(prisma)
    if (!target) return NextResponse.json({ period: null, appointments: [], waiting: [], hosts: [] } satisfies AppointmentsResponse)

    const [rows, students, hosts] = await Promise.all([
      prisma.renewalAppointment.findMany({
        where: { periodLabel: target.label, student: { leftAt: null } },
        include: appointmentInclude,
        orderBy: [{ appointmentAt: "asc" }, { createdAt: "asc" }],
      }),
      prisma.student.findMany({
        select: {
          id: true, firstName: true, lastName: true, tcNumber: true, grade: true,
          motherName: true, motherPhone: true, fatherName: true, fatherPhone: true,
        },
      }),
      getRenewalHosts(request, auth.value),
    ])

    const open = new Set(rows.filter((r) => r.status === "PLANLANDI").map((r) => r.studentId))
    const last = new Map<string, WaitingStudentDto["last"]>()
    for (const r of rows) last.set(r.studentId, { status: r.status, appointmentAt: r.appointmentAt.toISOString() })

    const result = resultLinker(rows)
    const body: AppointmentsResponse = {
      period: target.label,
      appointments: rows.map((r) => toAppointmentDto(r, auth.value.staffId, renewedStudentIds, result(r))),
      hosts,
      waiting: students
        .filter(
          (s) => canRenew(s.grade) && !renewedStudentIds.has(s.id) && !futureYearOnlyNewRegistrationStudentIds.has(s.id) && !open.has(s.id)
        )
        .map((s) => ({ ...s, last: last.get(s.id) ?? null }))
        .sort(
          (a, b) =>
            (parseStudentGradeLevel(a.grade) ?? 0) - (parseStudentGradeLevel(b.grade) ?? 0) ||
            `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "tr")
        ),
    }
    return NextResponse.json(body)
  } catch (error) {
    console.error("Error fetching renewal appointments:", error)
    return NextResponse.json({ error: "Randevular yüklenemedi" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "registrations", action: "create" }, { module: "randevularim", action: "view" })
  if (!auth.ok) return auth.response
  try {
    const body = await request.json().catch(() => null)
    const studentId = typeof body?.studentId === "string" ? body.studentId : ""
    if (!studentId) return NextResponse.json({ error: "Öğrenci seçin" }, { status: 400 })
    const valid = validateAppointment(body)
    if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 })
    if (isPastDay(valid.data.appointmentAt)) return NextResponse.json({ error: "Geçmiş bir güne randevu verilemez, tarihi kontrol edin" }, { status: 400 })

    const host = resolveHost(body, valid.data.meetWith, await getRenewalHosts(request, auth.value))
    if (!host) return NextResponse.json({ error: HOST_ERROR }, { status: 403 })

    const [{ target, renewedStudentIds }, student] = await Promise.all([
      getRenewalTargetContext(prisma),
      prisma.student.findFirst({ where: { id: studentId }, select: { id: true, grade: true, firstName: true, lastName: true } }),
    ])
    if (!target) return NextResponse.json({ error: "Açık bir kayıt yenileme dönemi bulunamadı" }, { status: 409 })
    if (!student) return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 })
    if (!canRenew(student.grade)) return NextResponse.json({ error: "Bu sınıf düzeyi için kayıt yenileme randevusu verilemez" }, { status: 409 })
    if (renewedStudentIds.has(student.id)) return NextResponse.json({ error: "Bu öğrencinin kaydı zaten yenilenmiş" }, { status: 409 })

    const created = await prisma.$transaction(async (tx) => {
      if (await hasOtherOpenAppointment(tx, { studentId, periodLabel: target.label })) return null
      return tx.renewalAppointment.create({
        data: {
          ...valid.data,
          ...host,
          studentId,
          periodLabel: target.label,
          createdById: auth.value.staffId,
          createdByName: `${auth.value.firstName} ${auth.value.lastName}`.trim(),
        },
        select: { id: true },
      })
    })
    if (!created) return NextResponse.json({ error: OPEN_APPOINTMENT_ERROR }, { status: 409 })
    notifyHost(host.hostId, auth.value.staffId, "Yeni randevu", `${zamanMetni(valid.data.appointmentAt)} · ${student.firstName} ${student.lastName} (Kayıt Yenileme)`)
    return NextResponse.json(created, { status: 201 })
  } catch (error) {
    console.error("Error creating renewal appointment:", error)
    return NextResponse.json({ error: "Randevu kaydedilemedi" }, { status: 500 })
  }
}
