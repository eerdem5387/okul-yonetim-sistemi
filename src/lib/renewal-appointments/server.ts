import type { Prisma } from "@prisma/client"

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
