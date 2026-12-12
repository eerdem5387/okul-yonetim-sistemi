/**
 * Öğretmen / rehberlik panosu verisi: sorumluluk raporu, uyum geçmişi, sınıflar, ödev, yoklama takvimi,
 * görüşler; rehberlik için sınavlar ve veli görüşmeleri.
 */
import { prisma } from "@/lib/prisma"
import { addDays, dayKey, keyToDate } from "@/lib/neredeyiz/calendar"
import {
  attendanceCalendar,
  computeStaffDuties,
  loadDutyContext,
  loadTeacherSlots,
  type AttendanceDay,
  type StaffDutyReport,
} from "./compute"
import { isoWeekKey } from "./pure"
import type { DutyRuleKey } from "./rules"

export type WeeklyCompliance = { week: string; weekStart: string; rule: DutyRuleKey; expected: number; done: number }

export type StaffOverview = {
  staff: { id: string; firstName: string; lastName: string; department: string; position: string | null; subject: string | null }
  hasActiveYear: boolean
  trackingSince: string | null
  report: StaffDutyReport | null
  history: WeeklyCompliance[]
  classes: Array<{ classId: string; name: string; subjects: string[]; weeklyLessons: number; studentCount: number }>
  counselorClasses: Array<{ id: string; name: string; studentCount: number }>
  homeworks: Array<{ id: string; title: string; className: string | null; createdAt: string; dueDate: string; assigned: number; completed: number }>
  attendanceDays: AttendanceDay[]
  comments: Array<{ id: string; studentId: string; studentName: string; type: string; isPositive: boolean; createdAt: string; preview: string }>
  exams: Array<{ id: string; name: string; examDate: string; status: string; results: number }>
  parentMeetings: Array<{ id: string; studentId: string; studentName: string; meetingDate: string }>
}

/** Haftalık uyum: yoklamada haftanın toplamı; diğer kurallarda haftanın son günkü değeri */
function weekly(snaps: Array<{ rule: string; day: string; expected: number; done: number }>): WeeklyCompliance[] {
  const map = new Map<string, WeeklyCompliance & { lastDay: string }>()
  for (const s of snaps) {
    const week = isoWeekKey(s.day)
    const key = `${week}|${s.rule}`
    const cur = map.get(key)
    // Pazartesi: haftanın ilk günü
    const wd = new Date(keyToDate(s.day)).getUTCDay() || 7
    const weekStart = addDays(s.day, 1 - wd)
    if (s.rule === "attendance") {
      if (cur) {
        cur.expected += s.expected
        cur.done += s.done
      } else map.set(key, { week, weekStart, rule: s.rule as DutyRuleKey, expected: s.expected, done: s.done, lastDay: s.day })
    } else if (!cur || s.day > cur.lastDay) {
      map.set(key, { week, weekStart, rule: s.rule as DutyRuleKey, expected: s.expected, done: s.done, lastDay: s.day })
    }
  }
  return [...map.values()]
    .map((w) => ({ week: w.week, weekStart: w.weekStart, rule: w.rule, expected: w.expected, done: w.done }))
    .sort((a, b) => a.week.localeCompare(b.week))
}

export async function loadStaffOverview(staffId: string): Promise<StaffOverview | null> {
  const staff = await prisma.staff.findUnique({
    where: { id: staffId },
    select: { id: true, firstName: true, lastName: true, department: true, position: true, subject: true },
  })
  if (!staff) return null
  const ctx = await loadDutyContext()
  const base: StaffOverview = {
    staff,
    hasActiveYear: !!ctx,
    trackingSince: ctx?.startDay ?? null,
    report: null,
    history: [],
    classes: [],
    counselorClasses: [],
    homeworks: [],
    attendanceDays: [],
    comments: [],
    exams: [],
    parentMeetings: [],
  }
  if (!ctx) return base

  const slots = await loadTeacherSlots(ctx, staffId)
  const counselorClasses = await prisma.class.findMany({
    where: { counselorId: staffId, academicYearId: ctx.year.id },
    select: { id: true, name: true, _count: { select: { students: true } } },
    orderBy: { name: "asc" },
  })
  const counselorClassIds = counselorClasses.map((c) => c.id)
  const yearStart = keyToDate(ctx.year.startKey)

  const [report, snaps, homeworks, comments, attendanceDays, exams, meetings, classCounts] = await Promise.all([
    computeStaffDuties(staffId, ctx),
    prisma.dutySnapshot.findMany({
      where: { staffId, day: { gte: addDays(ctx.today, -12 * 7) } },
      select: { rule: true, day: true, expected: true, done: true },
      orderBy: { day: "asc" },
    }),
    prisma.homework.findMany({
      where: { teacherId: staffId, createdAt: { gte: yearStart } },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: {
        id: true,
        title: true,
        createdAt: true,
        dueDate: true,
        class: { select: { name: true } },
        _count: { select: { assignments: true } },
        assignments: { where: { isCompleted: true }, select: { id: true } },
      },
    }),
    prisma.studentComment.findMany({
      where: { staffId, createdAt: { gte: yearStart } },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: {
        id: true,
        commentType: true,
        isPositive: true,
        createdAt: true,
        content: true,
        student: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
    slots.length ? attendanceCalendar(ctx, staffId, slots) : Promise.resolve([]),
    report_isCounselor(staff.department, counselorClassIds)
      ? prisma.exam.findMany({
          where: {
            examDate: { gte: yearStart },
            OR: [{ createdById: staffId }, ...(counselorClassIds.length ? [{ classId: { in: counselorClassIds } }] : [])],
          },
          orderBy: { examDate: "desc" },
          take: 30,
          select: { id: true, name: true, examDate: true, status: true, _count: { select: { results: true } } },
        })
      : Promise.resolve([]),
    counselorClassIds.length
      ? prisma.parentMeeting.findMany({
          where: { meetingDate: { gte: yearStart }, student: { classAssignments: { some: { classId: { in: counselorClassIds } } } } },
          orderBy: { meetingDate: "desc" },
          take: 40,
          select: { id: true, meetingDate: true, student: { select: { id: true, firstName: true, lastName: true } } },
        })
      : Promise.resolve([]),
    slots.length
      ? prisma.classStudent.groupBy({
          by: ["classId"],
          where: { classId: { in: [...new Set(slots.map((s) => s.classId))] }, student: { leftAt: null, preEnrollment: false } },
          _count: { _all: true },
        })
      : Promise.resolve([]),
  ])

  const counts = new Map(classCounts.map((c) => [c.classId, c._count._all]))
  const classMap = new Map<string, StaffOverview["classes"][number]>()
  for (const s of slots) {
    const c = classMap.get(s.classId) ?? { classId: s.classId, name: s.className, subjects: [], weeklyLessons: 0, studentCount: counts.get(s.classId) ?? 0 }
    c.weeklyLessons++
    if (!c.subjects.includes(s.subjectName)) c.subjects.push(s.subjectName)
    classMap.set(s.classId, c)
  }

  return {
    ...base,
    report,
    history: weekly(snaps),
    classes: [...classMap.values()].sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true })),
    counselorClasses: counselorClasses.map((c) => ({ id: c.id, name: c.name, studentCount: c._count.students })),
    homeworks: homeworks.map((h) => ({
      id: h.id,
      title: h.title,
      className: h.class?.name ?? null,
      createdAt: h.createdAt.toISOString(),
      dueDate: h.dueDate.toISOString(),
      assigned: h._count.assignments,
      completed: h.assignments.length,
    })),
    attendanceDays,
    comments: comments.map((c) => ({
      id: c.id,
      studentId: c.student.id,
      studentName: `${c.student.firstName} ${c.student.lastName}`,
      type: c.commentType,
      isPositive: c.isPositive,
      createdAt: c.createdAt.toISOString(),
      preview: c.content.length > 160 ? `${c.content.slice(0, 157)}…` : c.content,
    })),
    exams: exams.map((e) => ({ id: e.id, name: e.name, examDate: dayKey(e.examDate), status: e.status, results: e._count.results })),
    parentMeetings: meetings.map((m) => ({
      id: m.id,
      studentId: m.student.id,
      studentName: `${m.student.firstName} ${m.student.lastName}`,
      meetingDate: m.meetingDate.toISOString(),
    })),
  }
}

function report_isCounselor(department: string, counselorClassIds: string[]): boolean {
  return department === "REHBERLIK" || department === "BAS_REHBERLIK" || counselorClassIds.length > 0
}
