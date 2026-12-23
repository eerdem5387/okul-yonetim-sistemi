import { NextRequest, NextResponse } from "next/server"
import { requireSchoolScheduleRead } from "@/lib/schedules/read-access"
import { prisma } from "@/lib/prisma"
import { isoDateTR } from "@/lib/dates"
import { parseStudentGradeLevel } from "@/lib/student-grade-level"
import { plannedEtutRows } from "@/lib/schedules/etut-history/sync"
import { syncEtutHistoryBeforeWrite } from "@/lib/schedules/etut-history/extension"
import { addIsoDays, mondayOfIso, weeksBetween } from "@/lib/schedules/weeks"
import {
  buildStudentWeeklyEtutWorkbook,
  studentWeeklyEtutFilename,
  type WeeklyEtutRow,
} from "@/lib/schedules/student-weekly-etut-excel"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_WEEKS = 20
const ISO = /^\d{4}-\d{2}-\d{2}$/
const isDate = (s: string) => ISO.test(s) && !Number.isNaN(Date.parse(s))
const dateColumn = (iso: string) => new Date(`${iso}T00:00:00Z`)

/**
 * GET /api/schedules/student-weekly-etut                      → { today, firstWeek } (hafta seçici için)
 * GET /api/schedules/student-weekly-etut?from=YYYY-AA-GG&to=… → Excel; tarihlerin haftaları alınır
 * Sınıf düzeyi başına bir sayfa, öğrenci × gün × etüt. Biten etütler geçmiş kaydından
 * (o gün geçerli olan grup ve konu), bitmeyenler programın şu anki hâlinden okunur.
 */
export async function GET(request: NextRequest) {
  const auth = await requireSchoolScheduleRead(request)
  if (!auth.ok) return auth.response
  try {
    const sp = request.nextUrl.searchParams
    const today = isoDateTR()
    if (!sp.has("from") && !sp.has("to")) {
      const first = await prisma.etutHistory.aggregate({ _min: { date: true } })
      const iso = first._min.date?.toISOString().slice(0, 10) ?? today
      return NextResponse.json({ today, firstWeek: mondayOfIso(iso) })
    }
    const fromParam = sp.get("from") ?? ""
    const toParam = sp.get("to") ?? fromParam
    if (!isDate(fromParam) || !isDate(toParam) || toParam < fromParam) {
      return NextResponse.json({ error: "Geçerli bir hafta aralığı seçin" }, { status: 400 })
    }
    const from = mondayOfIso(fromParam)
    const to = addIsoDays(mondayOfIso(toParam), 6)
    if (addIsoDays(from, MAX_WEEKS * 7) <= to) {
      return NextResponse.json({ error: `Tek seferde en fazla ${MAX_WEEKS} hafta indirilebilir` }, { status: 400 })
    }

    await syncEtutHistoryBeforeWrite(prisma)
    const [students, history] = await Promise.all([
      prisma.student.findMany({
        where: { leftAt: null, preEnrollment: false },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          grade: true,
          classAssignments: {
            orderBy: { createdAt: "desc" },
            select: { class: { select: { name: true, grade: true, academicYear: { select: { isActive: true } } } } },
          },
        },
      }),
      prisma.etutHistory.findMany({
        where: { date: { gte: dateColumn(from), lte: dateColumn(to) } },
        select: {
          studentId: true,
          sourceId: true,
          date: true,
          dayOfWeek: true,
          startTime: true,
          endTime: true,
          kind: true,
          title: true,
          subtitle: true,
          topic: true,
          teacherName: true,
        },
      }),
    ])
    const recorded = new Set(history.map((h) => `${h.sourceId}|${h.date.toISOString().slice(0, 10)}`))
    const planned = await plannedEtutRows(prisma, from, to, recorded)
    const toRow = (r: (typeof history)[number], isPlanned: boolean): WeeklyEtutRow => ({
      studentId: r.studentId,
      date: r.date.toISOString().slice(0, 10),
      dayOfWeek: r.dayOfWeek,
      startTime: r.startTime,
      endTime: r.endTime,
      kind: r.kind,
      title: r.title,
      subtitle: r.subtitle,
      topic: r.topic?.trim() || null,
      teacherName: r.teacherName?.trim() || null,
      planned: isPlanned,
    })

    const wb = await buildStudentWeeklyEtutWorkbook(
      weeksBetween(from, mondayOfIso(to)),
      students.flatMap((s) => {
        const grade = parseStudentGradeLevel(s.grade)
        if (grade == null) return []
        const active = s.classAssignments.filter((a) => a.class.academicYear?.isActive)
        const current = active.find((a) => a.class.grade === grade) ?? active[0]
        return [{ id: s.id, name: `${s.firstName} ${s.lastName}`.trim(), grade, section: current?.class.name ?? null }]
      }),
      [...history.map((h) => toRow(h, false)), ...planned.map((p) => toRow(p, true))]
    )
    const buffer = await wb.xlsx.writeBuffer()
    return new NextResponse(buffer as ArrayBuffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="ogrenci-etut-programi.xlsx"; filename*=UTF-8''${encodeURIComponent(studentWeeklyEtutFilename(from, to))}`,
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("[student-weekly-etut GET]", error)
    return NextResponse.json({ error: "Excel oluşturulamadı" }, { status: 500 })
  }
}
