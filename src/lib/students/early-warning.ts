/**
 * Erken uyarı listesi: risk puanı, nedenler, son temas; sınıf bazında karşılaştırma (risk + son sınav ortalaması).
 */
import { prisma } from "@/lib/prisma"
import { dayKey, todayKey } from "@/lib/neredeyiz/calendar"
import { loadRiskForStudents } from "./risk"
import type { RiskReason } from "./risk-score"

export type EarlyWarningStudent = {
  id: string
  name: string
  classId: string
  className: string
  score: number
  reasons: RiskReason[]
  lastContact: string | null
  lastContactKind: "comment" | "meeting" | null
}

export type ClassComparison = {
  classId: string
  className: string
  students: number
  high: number
  medium: number
  avgRisk: number
  lastExam: { name: string; date: string; avgNet: number | null; participants: number } | null
}

export type EarlyWarningData = {
  today: string
  classes: Array<{ id: string; name: string }>
  students: EarlyWarningStudent[]
  comparison: ClassComparison[]
}

/** classIds null = aktif yılın tüm sınıfları */
export async function loadEarlyWarning(classIds: string[] | null): Promise<EarlyWarningData> {
  const today = todayKey()
  const year = await prisma.academicYear.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!year) return { today, classes: [], students: [], comparison: [] }
  const classes = await prisma.class.findMany({
    where: { academicYearId: year.id, ...(classIds ? { id: { in: classIds } } : {}) },
    select: { id: true, name: true },
  })
  classes.sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true }))
  const roster = await prisma.classStudent.findMany({
    where: { classId: { in: classes.map((c) => c.id) }, student: { leftAt: null, preEnrollment: false } },
    select: { classId: true, student: { select: { id: true, firstName: true, lastName: true } } },
  })
  const className = new Map(classes.map((c) => [c.id, c.name]))
  const ids = [...new Set(roster.map((r) => r.student.id))]
  const [risks, comments, meetings, results] = await Promise.all([
    loadRiskForStudents(ids, today),
    ids.length
      ? prisma.studentComment.groupBy({ by: ["studentId"], where: { studentId: { in: ids } }, _max: { createdAt: true } })
      : Promise.resolve([]),
    ids.length
      ? prisma.parentMeeting.groupBy({ by: ["studentId"], where: { studentId: { in: ids } }, _max: { meetingDate: true } })
      : Promise.resolve([]),
    ids.length
      ? prisma.examResult.findMany({
          where: { studentId: { in: ids }, exam: { status: "PUBLISHED" } },
          select: { studentId: true, netScore: true, exam: { select: { id: true, name: true, examDate: true } } },
        })
      : Promise.resolve([]),
  ])
  const lastComment = new Map(comments.map((c) => [c.studentId, c._max.createdAt]))
  const lastMeeting = new Map(meetings.map((m) => [m.studentId, m._max.meetingDate]))

  const students: EarlyWarningStudent[] = []
  const seen = new Set<string>()
  for (const r of roster) {
    if (seen.has(r.student.id)) continue
    seen.add(r.student.id)
    const risk = risks.get(r.student.id) ?? { score: 0, reasons: [] }
    const c = lastComment.get(r.student.id) ?? null
    const m = lastMeeting.get(r.student.id) ?? null
    const kind = c && (!m || c > m) ? "comment" : m ? "meeting" : null
    students.push({
      id: r.student.id,
      name: `${r.student.firstName} ${r.student.lastName}`,
      classId: r.classId,
      className: className.get(r.classId) ?? "",
      score: risk.score,
      reasons: risk.reasons,
      lastContact: kind === "comment" ? c!.toISOString() : kind === "meeting" ? m!.toISOString() : null,
      lastContactKind: kind,
    })
  }
  students.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "tr"))

  // Sınıf karşılaştırması: her sınıfın öğrencilerinin girdiği son yayınlanmış sınav
  const classOf = new Map(students.map((s) => [s.id, s.classId]))
  const examsByClass = new Map<string, Map<string, { name: string; date: Date; nets: number[] }>>()
  for (const res of results) {
    const cid = classOf.get(res.studentId)
    if (!cid) continue
    const byExam = examsByClass.get(cid) ?? new Map()
    const e = byExam.get(res.exam.id) ?? { name: res.exam.name, date: res.exam.examDate, nets: [] }
    if (res.netScore !== null) e.nets.push(res.netScore)
    byExam.set(res.exam.id, e)
    examsByClass.set(cid, byExam)
  }
  const comparison: ClassComparison[] = classes.map((c) => {
    const list = students.filter((s) => s.classId === c.id)
    const exams = [...(examsByClass.get(c.id)?.values() ?? [])].sort((a, b) => b.date.getTime() - a.date.getTime())
    const last = exams[0]
    return {
      classId: c.id,
      className: c.name,
      students: list.length,
      high: list.filter((s) => s.score >= 50).length,
      medium: list.filter((s) => s.score >= 25 && s.score < 50).length,
      avgRisk: list.length ? Math.round(list.reduce((s, x) => s + x.score, 0) / list.length) : 0,
      lastExam: last
        ? {
            name: last.name,
            date: dayKey(last.date),
            avgNet: last.nets.length ? Math.round((last.nets.reduce((s, n) => s + n, 0) / last.nets.length) * 100) / 100 : null,
            participants: last.nets.length,
          }
        : null,
    }
  })

  return { today, classes, students, comparison: comparison.filter((c) => c.students > 0) }
}
