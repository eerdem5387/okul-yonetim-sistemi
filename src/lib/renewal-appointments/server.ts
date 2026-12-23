import type { Prisma } from "@prisma/client"
import type { AppointmentDto, AppointmentHost, AppointmentParentRelation, AppointmentResult } from "./rules"

/**
 * Öğrencinin bu dönemde başka açık randevusu var mı? Öğrenci satırı kilitlenir; iki kişi aynı anda
 * randevu verirse ikincisi birincinin kaydını görür. İşlem (transaction) içinde çağrılmalı.
 */
export async function hasOtherOpenAppointment(
  tx: Prisma.TransactionClient,
  params: { studentId: string; periodLabel: string; exceptId?: string }
): Promise<boolean> {
  await tx.$queryRaw`SELECT "id" FROM "students" WHERE "id" = ${params.studentId} FOR UPDATE`
  const count = await tx.renewalAppointment.count({
    where: {
      studentId: params.studentId,
      periodLabel: params.periodLabel,
      status: "PLANLANDI",
      ...(params.exceptId ? { id: { not: params.exceptId } } : {}),
    },
  })
  return count > 0
}

export const OPEN_APPOINTMENT_ERROR = "Bu öğrencinin zaten planlanmış bir randevusu var"

export const appointmentInclude = { student: { select: { firstName: true, lastName: true, grade: true } } } satisfies Prisma.RenewalAppointmentInclude

export function toAppointmentDto(
  r: Prisma.RenewalAppointmentGetPayload<{ include: typeof appointmentInclude }>,
  actorId: string,
  renewedStudentIds: ReadonlySet<string>,
  result: AppointmentResult
): AppointmentDto {
  return {
    ...result,
    id: r.id,
    studentId: r.studentId,
    studentName: `${r.student.firstName} ${r.student.lastName}`,
    grade: r.student.grade,
    parentRelation: r.parentRelation as AppointmentParentRelation,
    parentName: r.parentName,
    parentPhone: r.parentPhone,
    appointmentAt: r.appointmentAt.toISOString(),
    meetWith: r.meetWith,
    hostId: r.hostId,
    note: r.note,
    status: r.status,
    createdByName: r.createdByName,
    mine: r.createdById === actorId,
    renewed: renewedStudentIds.has(r.studentId),
  }
}

/**
 * Görüşecek kişi: listeden seçilen yetkili (`hostId`) ya da elle yazılan ad. Var olan kişi, düzenleyenin
 * listesinde olmasa da korunur. `hostId` göndermeyen eski mobil sürüm adı değiştirirse bağ kaldırılır.
 */
export function resolveHost(
  body: { hostId?: unknown } | null,
  meetWith: string | null,
  hosts: readonly AppointmentHost[],
  current?: { hostId: string | null; meetWith: string | null }
): { hostId: string | null; meetWith: string | null } | null {
  if (body?.hostId === undefined) return { hostId: current && current.meetWith === meetWith ? current.hostId : null, meetWith }
  if (!body.hostId) return { hostId: null, meetWith }
  if (current?.hostId && current.hostId === body.hostId) return { hostId: current.hostId, meetWith: current.meetWith }
  const host = hosts.find((h) => h.id === body.hostId)
  return host ? { hostId: host.id, meetWith: host.name } : null
}
