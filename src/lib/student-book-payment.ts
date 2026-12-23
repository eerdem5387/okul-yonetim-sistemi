import type { Prisma } from "@prisma/client"
import { academicYearLabelsEquivalent, normalizeAcademicYearLabel } from "@/lib/student-registration-meta"

/**
 * Kitap durumu kayıt yenileme dönemine bağlıdır: öğrenci, açık dönem için "Aldı" işaretlenmediyse
 * "Almadı" sayılır. Yeni dönem açılınca kimsenin kaydı silinmeden herkes "Almadı" durumuna döner.
 *
 * `periodLabel`: açık dönem etiketi (getBookPeriodLabel). null ise (dönem yok) işarete doğrudan bakılır.
 */
type BookFields = { bookPaymentPaid: boolean | null; bookPaymentPeriodLabel: string | null }

const periodKey = (label: string | null) => (label ? normalizeAcademicYearLabel(label) : null)

export function isStudentBookReceived(s: BookFields, periodLabel: string | null): boolean {
  const key = periodKey(periodLabel)
  return s.bookPaymentPaid === true && (key === null || s.bookPaymentPeriodLabel === key)
}

/** Öğrenci satırını istemciye verirken: bookPaymentPaid açık döneme göre hesaplanmış değerdir. */
export function withBookStatus<T extends BookFields>(student: T, periodLabel: string | null): T {
  return { ...student, bookPaymentPaid: isStudentBookReceived(student, periodLabel) }
}

export function studentBookNotReceivedWhere(periodLabel: string | null): Prisma.StudentWhereInput {
  const key = periodKey(periodLabel)
  return {
    OR: [
      { bookPaymentPaid: false },
      { bookPaymentPaid: null },
      ...(key ? [{ bookPaymentPeriodLabel: null }, { bookPaymentPeriodLabel: { not: key } }] : []),
    ],
  }
}

export function bookCounts(students: BookFields[], periodLabel: string | null) {
  const received = students.filter((s) => isStudentBookReceived(s, periodLabel)).length
  return { received, notReceived: students.length - received }
}

/** Öğrenciye yazılacak alanlar. */
export function bookStatusData(received: boolean, periodLabel: string | null) {
  return { bookPaymentPaid: received, bookPaymentPeriodLabel: periodKey(periodLabel) }
}

/** Dönemin kayıt yenileme sözleşmesindeki "Kitap Alındı / Alınmadı" bilgisini öğrenciyle aynı tutar. */
export async function syncBookStatusToRenewal(
  tx: Prisma.TransactionClient,
  studentId: string,
  received: boolean,
  periodLabel: string | null
) {
  if (!periodLabel) return
  const renewals = await tx.renewal.findMany({ where: { studentId }, select: { id: true, contractData: true } })
  for (const r of renewals) {
    const data = (r.contractData ?? {}) as Prisma.JsonObject
    if (!academicYearLabelsEquivalent(data.academicYear, periodLabel) || data.bookReceived === received) continue
    await tx.renewal.update({ where: { id: r.id }, data: { contractData: { ...data, bookReceived: received } } })
  }
}
