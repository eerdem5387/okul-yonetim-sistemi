import type { Prisma } from "@prisma/client"
import type { StaffActor } from "@/lib/hr/actor"
import type { AppointmentStatus, ResultFields } from "@/lib/renewal-appointments/rules"

/** Randevu sonucunun iki tabloda da ortak olan sunucu parçaları */

export const NEXT_EXISTS = "Bu görüşmenin devamı zaten planlanmış"
export const UNDO_HAS_NEXT = "Bu görüşmenin devamı planlanmış. Geri almak için önce yeni randevuyu iptal edin."

export const actorName = (actor: StaffActor) => `${actor.firstName} ${actor.lastName}`.trim()

export const resultData = (r: ResultFields, actor: StaffActor) => ({
  status: r.status,
  resultNote: r.resultNote,
  resultAt: new Date(),
  resultByName: actorName(actor),
})

/** "Geri al": randevu yeniden planlandı olur, sonucu silinir */
export const CLEARED_RESULT = { status: "PLANLANDI" as const, resultNote: null, resultAt: null, resultByName: null }

type Appointment = {
  id: string
  category: string
  status: AppointmentStatus
  studentId: string | null
  appointmentAt: Date
  hostName: string
  resultNote: string | null
}

/**
 * Veli randevusunun sonucu öğrencinin Veli Görüşmeleri kaydıdır: gelindi ve not yazıldıysa kayıt açılır
 * ya da güncellenir, sonuç geri alınırsa kaldırılır.
 */
export async function syncParentMeeting(tx: Prisma.TransactionClient, a: Appointment): Promise<void> {
  if (a.category !== "VELI" || !a.studentId || a.status !== "GELDI" || !a.resultNote) {
    await tx.parentMeeting.deleteMany({ where: { appointmentId: a.id } })
    return
  }
  const data = { studentId: a.studentId, meetingDate: a.appointmentAt, notes: a.resultNote, counselorName: a.hostName }
  await tx.parentMeeting.upsert({ where: { appointmentId: a.id }, create: { ...data, appointmentId: a.id }, update: data })
}
