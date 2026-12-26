import { INCLUDE_PRE_ENROLLMENT, prisma } from "@/lib/prisma"
import type { StaffActor } from "@/lib/hr/actor"
import { staffBadges } from "@/lib/comms/unread"
import { visibleNoticesWhere } from "@/lib/comms/access"
import { isoDateTR } from "@/lib/dates"
import { buildEnrollmentRegistrationGradeBreakdown } from "@/lib/enrolled-grade-counts"
import { BOOK_FIELDS_SELECT, bookCounts } from "@/lib/student-book-payment"
import { gradeLevelLabel, k12GradeWhereClause, parseStudentGradeLevel } from "@/lib/student-grade-level"
import { academicYearLabelsEquivalent, getRenewalTargetContext } from "@/lib/student-registration-meta"
import { feeToNumber } from "@/lib/students/fee-quote"
import type { FounderOverview, GradeRow, YearSummary } from "./types"

const DAY = 24 * 60 * 60 * 1000
type Context = Awaited<ReturnType<typeof getRenewalTargetContext>>

/** Kaydını yenileyebilecek son sınıf: 12. sınıflar mezun olur, yenileme oranına katılmaz. */
const LAST_RENEWABLE_GRADE = 11

async function loadStudents() {
  return prisma.student.findMany({
    where: { AND: [k12GradeWhereClause(), INCLUDE_PRE_ENROLLMENT] },
    select: { id: true, grade: true, ...BOOK_FIELDS_SELECT },
  })
}
type StudentRow = Awaited<ReturnType<typeof loadStudents>>[number]

/** Kurucu panelindeki bir yılın sayıları; Kayıt İstatistikleri ile aynı tanımları kullanır. */
function yearSummary(ctx: Context, students: StudentRow[]): YearSummary {
  const breakdown = Object.values(buildEnrollmentRegistrationGradeBreakdown({ students, ...ctx }))
  const renewed = breakdown.reduce((sum, row) => sum + row.renewed, 0)
  // Sonraki yılın yeni kayıtları öğrenci listesinde "ön kayıt" olarak ayrı kümededir
  const future = ctx.periodAfterActiveYear
    ? students.filter((s) => ctx.futureYearOnlyNewRegistrationStudentIds.has(s.id)).length
    : 0
  const newRegistrations = breakdown.reduce((sum, row) => sum + row.newRegistration, 0) + future
  const books = bookCounts(
    students.filter(
      (s) =>
        ctx.renewedStudentIds.has(s.id) &&
        !ctx.newRegistrationStudentIds.has(s.id) &&
        !ctx.futureYearOnlyNewRegistrationStudentIds.has(s.id)
    ),
    ctx.target?.label ?? null
  )
  return { label: ctx.target?.label ?? "", total: renewed + newRegistrations, newRegistrations, renewed, books }
}

function gradeRows(next: Context, students: StudentRow[]): GradeRow[] {
  const breakdown = buildEnrollmentRegistrationGradeBreakdown({ students, ...next })
  return Array.from({ length: 8 }, (_, i) => i + 5).map((level) => {
    const row = breakdown[gradeLevelLabel(level)]
    return {
      grade: level,
      students: row.renewed + row.notRenewed + row.newRegistration,
      renewed: row.renewed,
      renewable: level <= LAST_RENEWABLE_GRADE,
      nextNew: students.filter(
        (s) => next.futureYearOnlyNewRegistrationStudentIds.has(s.id) && parseStudentGradeLevel(s.grade) === level
      ).length,
    }
  })
}

/** Yapılan sözleşmelerin adedi ve öğrenim ücreti toplamı (ayrılan öğrenciler hariç) */
async function contractTotals(label: string, since: Date) {
  const select = { contractData: true, createdAt: true } as const
  const where = { student: { leftAt: null } }
  const rows = (
    await Promise.all([
      prisma.renewal.findMany({ where, select }),
      prisma.newRegistration.findMany({ where, select }),
    ])
  )
    .flat()
    .map((row) => ({ ...row, data: (row.contractData ?? {}) as Record<string, unknown> }))
    .filter((row) => academicYearLabelsEquivalent(row.data.academicYear, label))
  return {
    count: rows.length,
    lastWeek: rows.filter((row) => row.createdAt >= since).length,
    tuition: rows.reduce((sum, row) => sum + (feeToNumber(row.data.studentTuitionFee) ?? 0), 0),
  }
}

async function appointmentCounts(periodLabel: string, dayStart: Date) {
  const base = { periodLabel, student: { leftAt: null } }
  const count = (where: object) => prisma.renewalAppointment.count({ where: { ...base, ...where } })
  const planned = { status: "PLANLANDI" as const }
  const [today, upcoming, waitingResult, came, missed] = await Promise.all([
    count({ status: { not: "IPTAL" }, appointmentAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY) } }),
    count({ ...planned, appointmentAt: { gte: dayStart } }),
    count({ ...planned, appointmentAt: { lt: dayStart } }),
    count({ status: "GELDI" }),
    count({ status: "GELMEDI" }),
  ])
  return { today, upcoming, waitingResult, came, missed }
}

async function commsSummary(actor: Pick<StaffActor, "staffId" | "department">, since: Date) {
  const visible = { deletedAt: null, ...visibleNoticesWhere(actor) }
  const [badges, sent, seen, groups] = await Promise.all([
    staffBadges(actor),
    prisma.officialNotice.count({ where: { ...visible, createdAt: { gte: since } } }),
    prisma.officialNotice.count({ where: { ...visible, createdAt: { gte: since }, seenAt: { not: null } } }),
    prisma.officialNotice.groupBy({
      by: ["batchId"],
      where: visible,
      _count: { _all: true, seenAt: true },
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: "desc" } },
      take: 5,
    }),
  ])
  const reps = await prisma.officialNotice.findMany({
    where: { batchId: { in: groups.map((g) => g.batchId) } },
    distinct: ["batchId"],
    select: {
      batchId: true,
      type: true,
      subject: true,
      senderStaff: { select: { firstName: true, lastName: true } },
      recipientStaff: { select: { firstName: true, lastName: true } },
    },
  })
  const byBatch = new Map(reps.map((r) => [r.batchId, r]))
  const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim()
  return {
    unreadNotices: badges.unreadNotices,
    unreadMessages: badges.unreadMessages,
    pendingRequests: badges.pendingRequests,
    openReports: badges.openReports,
    last30: { sent, seen },
    recent: groups.flatMap((g) => {
      const rep = byBatch.get(g.batchId)
      if (!rep) return []
      const total = g._count._all
      const recipient = fullName(rep.recipientStaff)
      return {
        id: g.batchId,
        type: rep.type,
        // Toplu gönderimde konu kişiye göre doldurulmuş olabilir; tek kişinin adı görünmesin
        subject: total > 1 ? rep.subject.replaceAll(recipient, "‹alıcı adı›") : rep.subject,
        sender: fullName(rep.senderStaff),
        recipient: total === 1 ? recipient : null,
        createdAt: g._max.createdAt?.toISOString() ?? "",
        total,
        seen: g._count.seenAt,
      }
    }),
  }
}

/** Derslerde yoklaması alınan son gün */
async function lastAttendanceDay() {
  const last = await prisma.attendance.findFirst({
    where: { kind: "CLASS" },
    orderBy: { date: "desc" },
    select: { date: true },
  })
  if (!last) return null
  const students = (status?: "ABSENT") =>
    prisma.attendance.groupBy({ by: ["studentId"], where: { kind: "CLASS", date: last.date, ...(status ? { status } : {}) } })
  const [taken, absent] = await Promise.all([students(), students("ABSENT")])
  return { date: last.date.toISOString().slice(0, 10), taken: taken.length, absent: absent.length }
}

async function schoolSummary(activeYear: { id: string; startDate: Date | null } | null, dayStart: Date) {
  const yearStart = activeYear?.startDate ?? new Date(0)
  const inYear = activeYear?.id ?? "-"
  const [students, classes, staff, onLeave, pendingLeaves, attendance, hrNew, hrMeeting, clubs, activities, parentMeetings, exams] =
    await Promise.all([
      prisma.student.count({ where: k12GradeWhereClause() }),
      prisma.class.count({ where: { academicYearId: inYear } }),
      prisma.staff.count({ where: { isActive: true, department: { not: "SUPER_ADMIN" } } }),
      prisma.staffLeave.count({
        where: { status: "APPROVED", startDate: { lt: new Date(dayStart.getTime() + DAY) }, endDate: { gte: dayStart } },
      }),
      prisma.staffLeave.count({ where: { status: "PENDING" } }),
      lastAttendanceDay(),
      prisma.hrJobApplication.count({ where: { status: "YENI" } }),
      prisma.hrJobApplication.count({ where: { status: "GORUSME" } }),
      prisma.club.count(),
      prisma.activityEvent.count({ where: { academicYearId: inYear } }),
      prisma.parentMeeting.count({ where: { meetingDate: { gte: yearStart } } }),
      prisma.exam.count({ where: { isActive: true, examDate: { gte: yearStart } } }),
    ])
  return { students, classes, staff, onLeave, pendingLeaves, attendance, hrNew, hrMeeting, clubs, activities, parentMeetings, exams }
}

export async function buildFounderOverview(actor: Pick<StaffActor, "staffId" | "department">): Promise<FounderOverview> {
  const now = new Date()
  const dayStart = new Date(`${isoDateTR(now)}T00:00:00+03:00`)
  const weekAgo = new Date(dayStart.getTime() - 6 * DAY)

  const [activeCtx, nextCtx, students, activeYear] = await Promise.all([
    getRenewalTargetContext(prisma, "active"),
    getRenewalTargetContext(prisma, "next"),
    loadStudents(),
    prisma.academicYear.findFirst({
      where: { isActive: true, parentActiveYearId: null },
      select: { id: true, startDate: true },
    }),
  ])
  const nextLabel = nextCtx.target?.label ?? null

  const [contracts, appointments, scholarship, scholarshipWeek, offers, candidates, comms, school] = await Promise.all([
    nextLabel ? contractTotals(nextLabel, weekAgo) : null,
    nextLabel ? appointmentCounts(nextLabel, dayStart) : null,
    nextLabel ? prisma.basvuru.count({ where: { donem: nextLabel } }) : 0,
    nextLabel ? prisma.basvuru.count({ where: { donem: nextLabel, createdAt: { gte: weekAgo } } }) : 0,
    prisma.teklifGorusmesi.count({ where: { sonlandirildi: false } }),
    prisma.adayOgrenciTespiti.count({ where: { sonlandirildi: false } }),
    commsSummary(actor, new Date(dayStart.getTime() - 30 * DAY)),
    schoolSummary(activeYear, dayStart),
  ])

  const grades = nextLabel ? gradeRows(nextCtx, students) : []
  const renewable = grades.filter((g) => g.renewable)
  return {
    active: activeCtx.target ? yearSummary(activeCtx, students) : null,
    next:
      nextLabel && contracts && appointments
        ? {
            ...yearSummary(nextCtx, students),
            renewable: renewable.reduce((sum, g) => sum + g.students, 0),
            renewedOfRenewable: renewable.reduce((sum, g) => sum + g.renewed, 0),
            contracts,
            appointments,
          }
        : null,
    grades,
    pipeline: { scholarship, scholarshipWeek, offers, candidates },
    comms,
    school,
  }
}
