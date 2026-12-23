import { prisma } from "@/lib/prisma"
import { getRenewalTargetContext } from "@/lib/student-registration-meta"
import { sendRandevuPush } from "./notify"
import { gonderimAnahtari, hatirlatmaPlani, type Hatirlatma, type HatirlatmaRandevusu } from "./reminder-plan"
import { RANDEVU_MODULE } from "./rules"

/** duty_reminders tablosunda bu modülün kayıtları */
const RULE = "randevu"
const GUN = 86_400_000
/** Sonucu girilmemiş randevu akşam özetinde en çok bu kadar gün sayılır */
const GERIYE_GUN = 30

/** Yaklaşan, geciken ve akşam özeti bildirimleri. Her randevu için her tür en fazla bir kez gönderilir. */
export async function runRandevuReminders({ now = new Date(), dryRun = false } = {}): Promise<{ sent: Hatirlatma[] }> {
  const where = {
    status: "PLANLANDI" as const,
    appointmentAt: { gte: new Date(now.getTime() - GERIYE_GUN * GUN), lt: new Date(now.getTime() + 2 * GUN) },
  }
  const [own, renewals, sekreterler] = await Promise.all([
    prisma.staffAppointment.findMany({ where, select: { id: true, hostId: true, category: true, studentName: true, appointmentAt: true } }),
    prisma.renewalAppointment.findMany({
      where: { ...where, student: { leftAt: null } },
      select: { id: true, hostId: true, studentId: true, appointmentAt: true, student: { select: { firstName: true, lastName: true } } },
    }),
    prisma.staff.findMany({
      where: { isActive: true, department: "OGRENCI_ISLERI", permissions: { some: { module: RANDEVU_MODULE, granted: true } } },
      select: { id: true },
    }),
  ])
  // Kaydı yenilenen öğrenci için hatırlatma gitmez
  const renewed = renewals.length ? (await getRenewalTargetContext(prisma)).renewedStudentIds : new Set<string>()
  const all: HatirlatmaRandevusu[] = [
    ...own.map((a) => ({ ...a, at: a.appointmentAt })),
    ...renewals
      .filter((a) => !renewed.has(a.studentId))
      .map((a) => ({ id: a.id, hostId: a.hostId, category: "KAYIT" as const, studentName: `${a.student.firstName} ${a.student.lastName}`, at: a.appointmentAt })),
  ]
  if (!all.length) return { sent: [] }

  // İşten ayrılmış personele bildirim gitmez
  const hostIds = [...new Set(all.map((r) => r.hostId).filter((x): x is string => !!x))]
  const active = new Set((await prisma.staff.findMany({ where: { id: { in: hostIds }, isActive: true }, select: { id: true } })).map((s) => s.id))
  const rows = all.filter((r) => !r.hostId || active.has(r.hostId))

  const logs = await prisma.dutyReminder.findMany({
    where: { rule: RULE, sentAt: { gte: new Date(now.getTime() - 3 * GUN) } },
    select: { staffId: true, itemKey: true, level: true },
  })
  const plan = hatirlatmaPlani(rows, sekreterler.map((s) => s.id), new Set(logs.map((l) => gonderimAnahtari(l.staffId, l.level, l.itemKey))), now)
  if (dryRun) return { sent: plan }

  for (const h of plan) {
    // Önce kayıt: iki çalışma çakışırsa aynı bildirim iki kez gitmez
    const { count } = await prisma.dutyReminder.createMany({
      data: h.keys.map((key) => ({ staffId: h.staffId, rule: RULE, itemKey: key, level: h.tur, channel: "push" })),
      skipDuplicates: true,
    })
    if (count) await sendRandevuPush([h.staffId], h.title, h.message, h.sekme)
  }
  return { sent: plan }
}
