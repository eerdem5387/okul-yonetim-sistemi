import { NextRequest, NextResponse } from "next/server"
import { resolveScheduleReader } from "@/lib/schedules/read-access"
import { prisma } from "@/lib/prisma"
import { isSuperAdmin } from "@/lib/permissions"
import { isStaffEligibleAsScheduleInstructor } from "@/lib/staff-counseling"
import { formatClubGradeLevels, formatClubGradeLevelsCompact } from "@/lib/club-grade-levels"
import { listGradeEtutExams } from "@/lib/schedules/grade-etut-exams"
import { DENEME_SINAVI_SUBJECT, normalizeTime } from "@/lib/schedules/lesson-slots"
import { gradeLevelWhereClause, parseStudentGradeLevel } from "@/lib/student-grade-level"

export const dynamic = "force-dynamic"

const studentSelect = {
  id: true,
  firstName: true,
  lastName: true,
  grade: true,
} as const
type Student = {
  id: string
  firstName: string
  lastName: string
  grade: string
}

const byName = (a: Student, b: Student) =>
  `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "tr")
/**
 * Öğrencilerin gerçek sınıf düzeyleri (ör. "6–7. sınıf") ve düzey başına öğrenci sayısı.
 * Grupta öğrenci yoksa grubun tanımlı düzeyleri kullanılır.
 */
function gradeInfo(students: Student[], configured: number[]) {
  const counts = new Map<number, number>()
  for (const s of students) {
    const g = parseStudentGradeLevel(s.grade)
    if (g != null) counts.set(g, (counts.get(g) ?? 0) + 1)
  }
  const levels = counts.size > 0 ? [...counts.keys()].sort((a, b) => a - b) : configured
  return {
    gradeBadge: levels.length > 0 ? `${formatClubGradeLevelsCompact(levels)}. sınıf` : null,
    gradeBreakdown: [...counts.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([grade, count]) => ({ grade, count })),
  }
}

const fullName = (p: { firstName: string; lastName: string } | null | undefined) =>
  p ? `${p.firstName} ${p.lastName}`.trim() : null

/**
 * GET /api/teacher/my-schedule?teacherId=
 * Öğretmenin haftalık programı tüm ayrıntısıyla: dersler (sınıf listesiyle),
 * ÖÇG / kulüp etütleri (konu, derslik, öğrenci listesi) ve deneme gözetmenlikleri.
 * Öğretmen rolündekiler yalnızca kendi programını görür.
 */
export async function GET(request: NextRequest) {
  const guard = await resolveScheduleReader(request)
  if (!guard.ok) return guard.response
  const { actor, ownOnly: readerOwnOnly } = guard.value
  try {
    let teacherId = request.nextUrl.searchParams.get("teacherId") || actor.staffId
    const ownOnly =
      readerOwnOnly ||
      (!isSuperAdmin(actor.department, actor.staffId) && isStaffEligibleAsScheduleInstructor(actor.department))
    if (ownOnly) teacherId = actor.staffId

    const [schedules, studySessions, clubSchedules, exams] = await Promise.all([
      prisma.schedule.findMany({
        where: { teacherId, isActive: true },
        include: {
          class: {
            select: {
              id: true,
              name: true,
              grade: true,
              section: true,
              students: { select: { student: { select: studentSelect } } },
            },
          },
        },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      }),
      prisma.studyGroupSession.findMany({
        where: { teacherId, isActive: true, studyGroup: { isActive: true } },
        include: {
          studyGroup: {
            select: {
              id: true,
              name: true,
              gradeLevels: true,
              notes: true,
              students: { select: { student: { select: studentSelect } } },
            },
          },
        },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      }),
      // Programın kendi öğretmeni; yoksa kulübün sorumlu öğretmeni
      prisma.clubSchedule.findMany({
        where: {
          isActive: true,
          OR: [{ instructorId: teacherId }, { instructorId: null, club: { instructorId: teacherId } }],
        },
        include: {
          club: {
            select: {
              id: true,
              name: true,
              gradeLevels: true,
              selections: { select: { student: { select: studentSelect } } },
            },
          },
          clubGroup: {
            select: {
              id: true,
              name: true,
              notes: true,
              isActive: true,
              students: { select: { student: { select: studentSelect } } },
            },
          },
          exclusions: { select: { studentId: true } },
        },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      }),
      listGradeEtutExams(),
    ])

    const lessons = schedules.map((s) => ({
      id: s.id,
      kind: "CLASS" as const,
      dayOfWeek: s.dayOfWeek,
      startTime: normalizeTime(s.startTime),
      endTime: normalizeTime(s.endTime),
      title: s.subjectName,
      room: s.room,
      class: {
        id: s.class.id,
        name: s.class.name,
        grade: s.class.grade,
        section: s.class.section,
      },
      students: s.class.students.map((m) => m.student).sort(byName),
    }))

    const study = studySessions.map((s) => {
      const students = s.studyGroup.students.map((m) => m.student).sort(byName)
      return {
        id: s.id,
        kind: "STUDY_GROUP" as const,
        dayOfWeek: s.dayOfWeek,
        startTime: normalizeTime(s.startTime),
        endTime: normalizeTime(s.endTime),
        title: s.studyGroup.name,
        topic: s.topic?.trim() || null,
        notes:
          [s.notes, s.studyGroup.notes]
            .map((n) => n?.trim())
            .filter(Boolean)
            .join("\n") || null,
        room: s.room,
        gradeLabel: formatClubGradeLevels(s.studyGroup.gradeLevels),
        ...gradeInfo(students, s.studyGroup.gradeLevels ?? []),
        students,
      }
    })

    const clubs = clubSchedules
      .filter((s) => !s.clubGroup || s.clubGroup.isActive)
      .map((s) => {
        const excluded = new Set(s.exclusions.map((e) => e.studentId))
        const raw = s.clubGroup
          ? s.clubGroup.students.map((m) => m.student)
          : s.club.selections.map((m) => m.student)
        const students = raw.filter((st) => !excluded.has(st.id)).sort(byName)
        return {
          id: s.id,
          kind: "CLUB" as const,
          dayOfWeek: s.dayOfWeek,
          startTime: normalizeTime(s.startTime),
          endTime: normalizeTime(s.endTime),
          title: s.club.name,
          groupName: s.clubGroup && s.clubGroup.name !== s.club.name ? s.clubGroup.name : null,
          notes:
            [s.notes, s.clubGroup?.notes]
              .map((n) => n?.trim())
              .filter(Boolean)
              .join("\n") || null,
          room: s.room,
          gradeLabel: formatClubGradeLevels(s.club.gradeLevels ?? []),
          ...gradeInfo(students, s.club.gradeLevels ?? []),
          students,
        }
      })

    const myExams = exams.filter((e) => e.proctors.some((p) => p.teacherId === teacherId))
    const examGrades = [...new Set(myExams.map((e) => e.grade))]
    const gradeCounts = new Map<number, number>()
    await Promise.all(
      examGrades.map(async (g) => {
        gradeCounts.set(g, await prisma.student.count({ where: gradeLevelWhereClause(g) }))
      }),
    )
    const deneme = myExams.map((e) => {
      const me = e.proctors.find((p) => p.teacherId === teacherId)
      return {
        id: e.id,
        kind: "DENEME" as const,
        dayOfWeek: e.dayOfWeek,
        startTime: normalizeTime(e.startTime),
        endTime: normalizeTime(e.endTime),
        title: e.title?.trim() || DENEME_SINAVI_SUBJECT,
        notes: e.notes,
        room: me?.room ?? null,
        grade: e.grade,
        gradeBadge: `${e.grade}. sınıf`,
        studentCount: gradeCounts.get(e.grade) ?? 0,
        otherProctors: e.proctors
          .filter((p) => p.teacherId !== teacherId)
          .map((p) => ({ name: fullName(p.teacher) ?? "", room: p.room })),
      }
    })

    return NextResponse.json({
      teacherId,
      lessons,
      etuts: [...study, ...clubs, ...deneme],
    })
  } catch (error) {
    console.error("[teacher/my-schedule]", error)
    return NextResponse.json({ error: "Program alınamadı" }, { status: 500 })
  }
}
