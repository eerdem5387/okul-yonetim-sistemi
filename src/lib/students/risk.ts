/**
 * Erken uyarı: öğrencilerin risk puanlarını veritabanından hesaplar (toplu sorgularla).
 */
import { prisma } from "@/lib/prisma"
import { addDays, dayKey, keyToDate, todayKey } from "@/lib/neredeyiz/calendar"
import { computeRiskScore, type RiskInput, type RiskResult } from "./risk-score"

export async function loadRiskForStudents(studentIds: string[], today: string = todayKey()): Promise<Map<string, RiskResult>> {
  const out = new Map<string, RiskResult>()
  if (!studentIds.length) return out
  const d28 = keyToDate(addDays(today, -28))
  const d14Key = addDays(today, -14)
  const d30 = keyToDate(addDays(today, -30))
  const d150 = keyToDate(addDays(today, -150))
  const todayStart = keyToDate(today)

  const [attendance, results, assignments, comments] = await Promise.all([
    prisma.attendance.findMany({
      where: { studentId: { in: studentIds }, date: { gte: addHours(d28, -3) } },
      select: { studentId: true, date: true, status: true },
    }),
    prisma.examResult.findMany({
      where: { studentId: { in: studentIds }, exam: { status: "PUBLISHED", examDate: { gte: d150 } } },
      select: { studentId: true, netScore: true, percentile: true, exam: { select: { name: true, examDate: true } } },
      orderBy: { exam: { examDate: "desc" } },
    }),
    prisma.homeworkAssignment.findMany({
      where: { studentId: { in: studentIds }, homework: { isActive: true, dueDate: { gte: d28, lt: todayStart } } },
      select: { studentId: true, isCompleted: true },
    }),
    prisma.studentComment.groupBy({
      by: ["studentId"],
      where: { studentId: { in: studentIds }, isPositive: false, createdAt: { gte: d30 } },
      _count: { _all: true },
    }),
  ])

  const inputs = new Map<string, RiskInput>()
  const get = (id: string) => {
    let i = inputs.get(id)
    if (!i) {
      i = { attendanceTotal: 0, absences: 0, absencesRecent14: 0, absencesPrev14: 0, lastNets: [], homeworkDue: 0, homeworkMissed: 0, negativeComments: 0 }
      inputs.set(id, i)
    }
    return i
  }
  for (const a of attendance) {
    const k = dayKey(a.date)
    if (k < addDays(today, -28)) continue
    const i = get(a.studentId)
    i.attendanceTotal++
    if (a.status === "ABSENT") {
      i.absences++
      if (k > d14Key) i.absencesRecent14++
      else i.absencesPrev14++
    }
  }
  for (const r of results) {
    const i = get(r.studentId)
    if (i.lastNets.length < 2) i.lastNets.push({ examName: r.exam.name, net: r.netScore, percentile: r.percentile })
  }
  for (const h of assignments) {
    const i = get(h.studentId)
    i.homeworkDue++
    if (!h.isCompleted) i.homeworkMissed++
  }
  for (const c of comments) get(c.studentId).negativeComments = c._count._all

  for (const id of studentIds) out.set(id, computeRiskScore(get(id)))
  return out
}

function addHours(d: Date, h: number): Date {
  return new Date(d.getTime() + h * 3600_000)
}
