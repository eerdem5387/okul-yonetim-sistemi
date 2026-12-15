import { NextRequest, NextResponse } from "next/server"
import { requireStudentDashboardReader } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { isoDateTR } from "@/lib/dates"
import { isoDayOfWeek, trInstant } from "@/lib/schedules/etut-history/sync"
import { syncEtutHistoryBeforeWrite } from "@/lib/schedules/etut-history/extension"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const DAY_MS = 24 * 60 * 60 * 1000

function mondayOf(isoDate: string): string {
  const dow = isoDayOfWeek(isoDate)
  return isoDateTR(new Date(trInstant(isoDate, "12:00").getTime() - (dow - 1) * DAY_MS))
}

function shift(isoDate: string, days: number): string {
  return isoDateTR(new Date(trInstant(isoDate, "12:00").getTime() + days * DAY_MS))
}

/**
 * GET /api/students/[id]/etut-history?week=YYYY-AA-GG
 * Öğrencinin geçmiş etüt kayıtları (ÖÇG / kulüp / deneme): bitmiş her etüt saatinde öğrencinin
 * grubu, öğretmeni, konusu ve dersliği; o güne ait yoklama durumu varsa onunla birlikte.
 * week verilmezse içinde bulunulan hafta. Personel (Öğrenci Panosu yetkisi) ve kendi çocuğu için veli okur.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: studentId } = await params
  const auth = await requireStudentDashboardReader(request, studentId)
  if (!auth.ok) return auth.response

  try {
    // Biten etüt saatleri anında görünsün
    // (en fazla birkaç saniye bekler; gecikirse kayıtlar bir sonraki açılışta görünür)
    await syncEtutHistoryBeforeWrite(prisma)

    const weekParam = request.nextUrl.searchParams.get("week") ?? ""
    const today = isoDateTR()
    const weekStart = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? weekParam : today)
    const weekEnd = shift(weekStart, 6)

    const [entries, dates] = await Promise.all([
      prisma.etutHistory.findMany({
        where: {
          studentId,
          date: { gte: new Date(`${weekStart}T00:00:00Z`), lte: new Date(`${weekEnd}T00:00:00Z`) },
        },
        orderBy: [{ date: "desc" }, { startTime: "desc" }],
      }),
      prisma.etutHistory.groupBy({
        by: ["date"],
        where: { studentId },
        _count: { _all: true },
        orderBy: { date: "desc" },
      }),
    ])

    // Bu haftanın ÖÇG / kulüp yoklamaları (gün + program eşleşmesiyle)
    const attendances = await prisma.attendance.findMany({
      where: {
        studentId,
        kind: { in: ["STUDY_GROUP", "CLUB"] },
        date: { gte: trInstant(shift(weekStart, -1), "00:00"), lte: trInstant(shift(weekEnd, 1), "23:59") },
      },
      select: { studyGroupSessionId: true, clubScheduleId: true, date: true, status: true, note: true },
    })
    const attendanceByKey = new Map<string, { status: string; note: string | null }>()
    for (const a of attendances) {
      const src = a.studyGroupSessionId ?? a.clubScheduleId
      if (src) attendanceByKey.set(`${src}|${isoDateTR(a.date)}`, { status: a.status, note: a.note })
    }

    // Kayıt olan haftalar (hafta seçici için)
    const weekCounts = new Map<string, number>()
    for (const d of dates) {
      const w = mondayOf(d.date.toISOString().slice(0, 10))
      weekCounts.set(w, (weekCounts.get(w) ?? 0) + d._count._all)
    }

    return NextResponse.json({
      weekStart,
      weekEnd,
      today,
      currentWeekStart: mondayOf(today),
      weeks: [...weekCounts.entries()].map(([start, count]) => ({ weekStart: start, count })),
      entries: entries.map((e) => {
        const date = e.date.toISOString().slice(0, 10)
        const att = attendanceByKey.get(`${e.sourceId}|${date}`)
        return {
          id: e.id,
          date,
          dayOfWeek: e.dayOfWeek,
          startTime: e.startTime,
          endTime: e.endTime,
          kind: e.kind,
          title: e.title,
          subtitle: e.subtitle,
          topic: e.topic,
          teacherName: e.teacherName,
          room: e.room,
          attendance: att?.status ?? null,
          attendanceNote: att?.note ?? null,
        }
      }),
    })
  } catch (error) {
    console.error("[student etut-history GET]", error)
    return NextResponse.json({ error: "Geçmiş etüt kayıtları alınamadı" }, { status: 500 })
  }
}
