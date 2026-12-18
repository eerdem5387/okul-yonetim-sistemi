import { NextRequest, NextResponse } from "next/server"
import { requireSchoolScheduleRead } from "@/lib/schedules/read-access"
import { prisma } from "@/lib/prisma"
import { isoDateTR } from "@/lib/dates"
import { isoDayOfWeek, loadDayFilter, trInstant } from "@/lib/schedules/etut-history/sync"
import { syncEtutHistoryBeforeWrite } from "@/lib/schedules/etut-history/extension"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const DAY_MS = 24 * 60 * 60 * 1000
/** Tek istekte okunabilecek en uzun aralık */
const MAX_RANGE_DAYS = 400
const ISO = /^\d{4}-\d{2}-\d{2}$/

const shift = (iso: string, days: number) => isoDateTR(new Date(trInstant(iso, "12:00").getTime() + days * DAY_MS))
const mondayOf = (iso: string) => shift(iso, -(isoDayOfWeek(iso) - 1))
const dateColumn = (iso: string) => new Date(`${iso}T00:00:00Z`)
const nowHHMM = (now: Date) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Istanbul" }).format(now)

type Entry = {
  date: string
  dayOfWeek: number
  startTime: string
  endTime: string
  sourceId: string
  groupKey: string
  topic: string | null
  /** Konuyu programa giren personel */
  topicSetByName: string | null
  teacherName: string | null
  room: string | null
  /** Geçmişte o saate kayıtlı öğrenci sayısı */
  studentCount: number
  attendance: { present: number; absent: number; late: number; excused: number } | null
  /** Henüz yapılmamış (bu hafta ileride): programdaki şu anki konu */
  planned: boolean
}

/**
 * GET /api/study-groups/topic-history?from=YYYY-AA-GG&to=YYYY-AA-GG[&group=<grup anahtarı>]
 * ÖÇG konu geçmişi: hangi gün hangi gruba hangi konu işlendi. Etüt geçmişindeki (EtutHistory) öğrenci
 * bazlı kayıtlar etüt saati başına tekilleştirilir; o günün yoklama özeti eklenir. Aralık bugünü
 * kapsıyorsa henüz yapılmamış etütler programdaki konuyla "planlanan" olarak döner.
 * Grup anahtarı: grup id'si; programı silinmiş eski kayıtlar için "t:<grup adı>".
 */
export async function GET(request: NextRequest) {
  const auth = await requireSchoolScheduleRead(request)
  if (!auth.ok) return auth.response

  try {
    await syncEtutHistoryBeforeWrite(prisma)

    const now = new Date()
    const today = isoDateTR(now)
    const sp = request.nextUrl.searchParams
    const fromParam = sp.get("from") ?? ""
    const toParam = sp.get("to") ?? ""
    let from = ISO.test(fromParam) ? fromParam : mondayOf(today)
    let to = ISO.test(toParam) ? toParam : shift(from, 6)
    if (to < from) [from, to] = [to, from]
    if ((dateColumn(to).getTime() - dateColumn(from).getTime()) / DAY_MS > MAX_RANGE_DAYS) {
      return NextResponse.json({ error: `En fazla ${MAX_RANGE_DAYS} günlük aralık seçilebilir` }, { status: 400 })
    }
    const groupParam = (sp.get("group") ?? "").trim()

    const [groups, allSessions, bounds] = await Promise.all([
      prisma.studyGroup.findMany({
        select: { id: true, name: true, gradeLevels: true, isActive: true, _count: { select: { students: true } } },
      }),
      prisma.studyGroupSession.findMany({
        select: {
          id: true,
          studyGroupId: true,
          dayOfWeek: true,
          startTime: true,
          endTime: true,
          room: true,
          topic: true,
          topicSetByName: true,
          isActive: true,
          teacher: { select: { firstName: true, lastName: true } },
          studyGroup: { select: { isActive: true, _count: { select: { students: true } } } },
        },
      }),
      prisma.etutHistory.aggregate({
        where: { kind: "STUDY_GROUP" },
        _min: { date: true },
        _max: { date: true },
      }),
    ])
    const groupOfSession = new Map(allSessions.map((s) => [s.id, s.studyGroupId]))
    const groupByName = new Map<string, string>()
    for (const g of groups) if (!groupByName.has(g.name)) groupByName.set(g.name, g.id)
    /** Programı silinmiş kayıt: aynı adlı grup varsa ona, yoksa ada göre ayrı anahtar */
    const keyOf = (sourceId: string, title: string) =>
      groupOfSession.get(sourceId) ?? groupByName.get(title) ?? `t:${title}`

    let sourceFilter: object = {}
    if (groupParam) {
      if (groupParam.startsWith("t:")) {
        sourceFilter = { title: groupParam.slice(2) }
      } else {
        const g = groups.find((x) => x.id === groupParam)
        if (!g) return NextResponse.json({ error: "Grup bulunamadı" }, { status: 404 })
        const ids = allSessions.filter((s) => s.studyGroupId === g.id).map((s) => s.id)
        sourceFilter = { OR: [{ sourceId: { in: ids } }, { title: g.name }] }
      }
    }

    const [history, attendance] = await Promise.all([
      prisma.etutHistory.groupBy({
        by: ["date", "sourceId", "dayOfWeek", "startTime", "endTime", "title", "topic", "topicSetByName", "teacherName", "room"],
        where: { kind: "STUDY_GROUP", date: { gte: dateColumn(from), lte: dateColumn(to) }, ...sourceFilter },
        _count: { _all: true },
      }),
      prisma.attendance.groupBy({
        by: ["studyGroupSessionId", "date", "status"],
        where: {
          kind: "STUDY_GROUP",
          studyGroupSessionId: { not: null },
          date: { gte: trInstant(shift(from, -1), "00:00"), lte: trInstant(shift(to, 1), "23:59") },
        },
        _count: { _all: true },
      }),
    ])

    const attendanceByKey = new Map<string, NonNullable<Entry["attendance"]>>()
    for (const a of attendance) {
      if (!a.studyGroupSessionId) continue
      const key = `${a.studyGroupSessionId}|${isoDateTR(a.date)}`
      const cur = attendanceByKey.get(key) ?? { present: 0, absent: 0, late: 0, excused: 0 }
      const n = a._count._all
      if (a.status === "PRESENT") cur.present += n
      else if (a.status === "ABSENT") cur.absent += n
      else if (a.status === "LATE") cur.late += n
      else if (a.status === "EXCUSED") cur.excused += n
      attendanceByKey.set(key, cur)
    }

    const entries: Entry[] = []
    const recorded = new Set<string>()
    const titleOfKey = new Map<string, string>()
    for (const h of history) {
      const date = h.date.toISOString().slice(0, 10)
      const groupKey = keyOf(h.sourceId, h.title)
      if (groupParam && groupKey !== groupParam) continue
      if (groupKey.startsWith("t:")) titleOfKey.set(groupKey, h.title)
      const key = `${h.sourceId}|${date}`
      // Aynı saatte konu/öğretmen aynı olduğundan normalde tek satırdır; olası farklılıkları birleştir
      const existing = recorded.has(key) ? entries.find((e) => e.sourceId === h.sourceId && e.date === date) : null
      if (existing) {
        existing.studentCount += h._count._all
        continue
      }
      recorded.add(key)
      entries.push({
        date,
        dayOfWeek: h.dayOfWeek,
        startTime: h.startTime,
        endTime: h.endTime,
        sourceId: h.sourceId,
        groupKey,
        topic: h.topic?.trim() || null,
        topicSetByName: h.topicSetByName,
        teacherName: h.teacherName,
        room: h.room,
        studentCount: h._count._all,
        attendance: attendanceByKey.get(key) ?? null,
        planned: false,
      })
    }

    // Henüz yapılmamış etütler: bugün (bitmemiş) ve sonrası, programdaki konuyla
    if (to >= today) {
      const planFrom = from > today ? from : today
      const isSchoolDay = await loadDayFilter(prisma, planFrom, to)
      const nowTime = nowHHMM(now)
      for (let d = planFrom; d <= to; d = shift(d, 1)) {
        if (!isSchoolDay(d)) continue
        const dow = isoDayOfWeek(d)
        for (const s of allSessions) {
          if (!s.isActive || !s.studyGroup.isActive || s.dayOfWeek !== dow) continue
          if (groupParam && s.studyGroupId !== groupParam) continue
          if (recorded.has(`${s.id}|${d}`)) continue
          if (d === today && s.endTime.slice(0, 5) <= nowTime) continue
          entries.push({
            date: d,
            dayOfWeek: dow,
            startTime: s.startTime.slice(0, 5),
            endTime: s.endTime.slice(0, 5),
            sourceId: s.id,
            groupKey: s.studyGroupId,
            topic: s.topic?.trim() || null,
            topicSetByName: s.topicSetByName,
            teacherName: `${s.teacher.firstName} ${s.teacher.lastName}`.trim(),
            room: s.room?.trim() || null,
            studentCount: s.studyGroup._count.students,
            attendance: null,
            planned: true,
          })
        }
      }
    }

    entries.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))

    const usedKeys = new Set(entries.map((e) => e.groupKey))
    const groupList = [
      ...groups
        .filter((g) => g.isActive || usedKeys.has(g.id))
        .map((g) => ({
          key: g.id,
          name: g.name,
          gradeLevels: g.gradeLevels,
          studentCount: g._count.students,
          active: g.isActive,
        })),
      ...[...titleOfKey.entries()].map(([key, name]) => ({
        key,
        name,
        gradeLevels: [] as number[],
        studentCount: 0,
        active: false,
      })),
    ].sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true }))

    return NextResponse.json({
      from,
      to,
      today,
      firstDate: bounds._min.date ? bounds._min.date.toISOString().slice(0, 10) : null,
      lastDate: bounds._max.date ? bounds._max.date.toISOString().slice(0, 10) : null,
      groups: groupList,
      entries,
    })
  } catch (error) {
    console.error("[study-groups topic-history GET]", error)
    return NextResponse.json({ error: "ÖÇG konu geçmişi alınamadı" }, { status: 500 })
  }
}
