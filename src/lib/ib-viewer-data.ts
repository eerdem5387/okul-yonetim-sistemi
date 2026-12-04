import { ActivityVerificationStatus, type Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import {
  activityMainTypeToIbViewer,
  emptyIbMainTypeCounts,
} from "@/lib/activity-main-type-to-ib-viewer"

const APPROVED = ActivityVerificationStatus.ONAYLANDI

/**
 * IB Viewer istatistikleri — yalnızca okuma yapar.
 *
 * Tanımlar:
 * - "Faaliyet": en az bir katılımı ONAYLANDI olan faaliyet (activity_events satırı). Aynı faaliyete
 *   katılan 30 öğrenci 1 faaliyet sayılır.
 * - "Katılım": ONAYLANDI durumdaki öğrenci-faaliyet eşleşmesi (activity_participants satırı).
 * - Öğrencinin katılım oranı = katıldığı onaylı faaliyet / kapsamdaki onaylı faaliyet sayısı.
 *
 * `eventWhere` akademik yıl kapsamıdır (bkz. resolveActivityYearScope); boş nesne tüm yıllar demektir.
 */

function approvedParticipantWhere(
  eventWhere: Prisma.ActivityEventWhereInput
): Prisma.ActivityParticipantWhereInput {
  return { verificationStatus: APPROVED, activity: eventWhere }
}

/** Kapsamdaki onaylı faaliyet sayısı (farklı faaliyetler). */
async function countApprovedActivities(eventWhere: Prisma.ActivityEventWhereInput): Promise<number> {
  return prisma.activityEvent.count({
    where: { AND: [eventWhere, { participants: { some: { verificationStatus: APPROVED } } }] },
  })
}

export async function getIbViewerDashboardStats(eventWhere: Prisma.ActivityEventWhereInput = {}) {
  const rows = await prisma.activityParticipant.findMany({
    where: approvedParticipantWhere(eventWhere),
    select: {
      studentId: true,
      activityId: true,
      activity: { select: { mainType: true } },
      student: { select: { firstName: true, lastName: true } },
    },
  })

  const byMainType = emptyIbMainTypeCounts()
  const seenActivities = new Set<string>()
  const studentCountMap = new Map<string, { studentId: string; name: string; count: number }>()

  for (const row of rows) {
    if (!seenActivities.has(row.activityId)) {
      seenActivities.add(row.activityId)
      byMainType[activityMainTypeToIbViewer(row.activity.mainType)]++
    }

    const name = row.student ? `${row.student.firstName} ${row.student.lastName}` : "Bilinmeyen"
    const prev = studentCountMap.get(row.studentId)
    if (prev) prev.count++
    else studentCountMap.set(row.studentId, { studentId: row.studentId, name, count: 1 })
  }

  const students = Array.from(studentCountMap.values()).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, "tr")
  )

  return {
    /** Onaylı (farklı) faaliyet sayısı */
    total: seenActivities.size,
    /** Onaylı öğrenci katılımı sayısı */
    totalParticipations: rows.length,
    /** Faaliyet türüne göre onaylı faaliyet sayısı */
    byMainType,
    students,
  }
}

export async function getIbViewerStudentDashboard(
  studentId: string,
  eventWhere: Prisma.ActivityEventWhereInput = {}
) {
  const [student, allActivitiesCount, studentRows] = await Promise.all([
    prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, firstName: true, lastName: true, grade: true },
    }),
    countApprovedActivities(eventWhere),
    prisma.activityParticipant.findMany({
      where: { studentId, ...approvedParticipantWhere(eventWhere) },
      select: { activity: { select: { mainType: true } } },
    }),
  ])

  if (!student) return null

  const byMainType = emptyIbMainTypeCounts()
  for (const row of studentRows) {
    byMainType[activityMainTypeToIbViewer(row.activity.mainType)]++
  }

  // (activityId, studentId) benzersiz olduğundan satır sayısı = katıldığı farklı faaliyet sayısı
  const totalParticipations = studentRows.length
  const participationPercent =
    allActivitiesCount > 0
      ? Math.min(100, Math.round((totalParticipations / allActivitiesCount) * 100))
      : 0

  return {
    student: {
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      fullName: `${student.firstName} ${student.lastName}`,
      grade: student.grade,
    },
    totalParticipations,
    allActivitiesCount,
    participationPercent,
    byMainType,
  }
}

function formatDuration(a: {
  durationHours: number | null
  durationDays: number | null
  durationMonths: number | null
  durationYears: number | null
}, language: "tr" | "en"): string | null {
  const parts: string[] = []
  const add = (n: number | null, tr: string, en: string, enPlural: string) => {
    if (n && n > 0) parts.push(language === "en" ? `${n} ${n === 1 ? en : enPlural}` : `${n} ${tr}`)
  }
  add(a.durationYears, "yıl", "year", "years")
  add(a.durationMonths, "ay", "month", "months")
  add(a.durationDays, "gün", "day", "days")
  add(a.durationHours, "saat", "hour", "hours")
  return parts.length ? parts.join(" ") : null
}

export async function getApprovedActivitiesForStudentPdf(
  studentId: string,
  eventWhere: Prisma.ActivityEventWhereInput = {},
  language: "tr" | "en" = "tr"
) {
  const rows = await prisma.activityParticipant.findMany({
    where: { studentId, ...approvedParticipantWhere(eventWhere) },
    select: {
      id: true,
      verifiedAt: true,
      participationPhotoUrl: true,
      activity: {
        select: {
          id: true,
          title: true,
          mainType: true,
          startDate: true,
          endDate: true,
          location: true,
          organizerName: true,
          description: true,
          outcome: true,
          evidenceUrls: true,
          durationHours: true,
          durationDays: true,
          durationMonths: true,
          durationYears: true,
          _count: { select: { participants: true } },
        },
      },
    },
    orderBy: { activity: { startDate: "asc" } },
  })

  return rows.map((r) => ({
    participantId: r.id,
    activityId: r.activity.id,
    title: r.activity.title,
    description: r.activity.description,
    outcome: r.activity.outcome,
    location: r.activity.location,
    startDate: r.activity.startDate,
    endDate: r.activity.endDate,
    organizerName: r.activity.organizerName,
    participantCount: r.activity._count.participants,
    duration: formatDuration(r.activity, language),
    evidence: r.participationPhotoUrl || r.activity.evidenceUrls[0] || "",
    /** Katılımın onaylandığı tarih (yoksa PDF'te gösterilmez) */
    verifiedAt: r.verifiedAt,
    mainTypeLabel: activityMainTypeToIbViewer(r.activity.mainType),
  }))
}
