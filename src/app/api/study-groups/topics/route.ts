import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { requireSchoolScheduleRead } from "@/lib/schedules/read-access"
import { prisma } from "@/lib/prisma"
import { syncEtutHistoryBeforeWrite } from "@/lib/schedules/etut-history/extension"
import { snapshotRunningStudySessions } from "@/lib/schedules/etut-history/sync"
import { topicAuthor } from "@/lib/schedules/topic-author"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const SUGGESTION_DAYS = 120
const MAX_UPDATES = 1000

/**
 * GET /api/study-groups/topics
 * ÖÇG konu girişi tablosu: tüm etkin ÖÇG atamaları, her birinin en son işlenmiş (etüt geçmişine yazılmış)
 * konusu ve öğretmen bazında daha önce kullanılan konu önerileri.
 */
export async function GET(request: NextRequest) {
  const auth = await requireSchoolScheduleRead(request)
  if (!auth.ok) return auth.response
  try {
    const sessions = await prisma.studyGroupSession.findMany({
      where: { isActive: true, studyGroup: { isActive: true } },
      select: {
        id: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
        topic: true,
        topicSetByName: true,
        topicSetAt: true,
        updatedAt: true,
        teacher: { select: { id: true, firstName: true, lastName: true, subject: true } },
        studyGroup: { select: { id: true, name: true, gradeLevels: true, _count: { select: { students: true } } } },
      },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    })

    const ids = sessions.map((s) => s.id)
    const since = new Date(Date.now() - SUGGESTION_DAYS * 24 * 60 * 60 * 1000)
    const [lastRecorded, usedTopics] = await Promise.all([
      ids.length
        ? prisma.etutHistory.findMany({
            where: { kind: "STUDY_GROUP", sourceId: { in: ids }, topic: { not: null } },
            orderBy: [{ date: "desc" }],
            distinct: ["sourceId"],
            select: { sourceId: true, topic: true, room: true, date: true },
          })
        : Promise.resolve([]),
      prisma.etutHistory.groupBy({
        by: ["teacherId", "topic"],
        where: { kind: "STUDY_GROUP", date: { gte: since }, topic: { not: null }, teacherId: { not: null } },
        _max: { date: true },
      }),
    ])
    const lastBySession = new Map(lastRecorded.map((r) => [r.sourceId, r]))

    // Öğretmen → konu önerileri (en son kullanılan önce); şu anki konular da dahil
    const suggestions: Record<string, string[]> = {}
    const push = (teacherId: string, topic: string | null | undefined) => {
      const t = topic?.trim()
      if (!t) return
      const list = (suggestions[teacherId] ??= [])
      if (!list.includes(t)) list.push(t)
    }
    for (const u of [...usedTopics].sort((a, b) => (b._max.date?.getTime() ?? 0) - (a._max.date?.getTime() ?? 0))) {
      if (u.teacherId) push(u.teacherId, u.topic)
    }
    for (const s of sessions) push(s.teacher.id, s.topic)

    const rooms = [...new Set(sessions.map((s) => s.room?.trim()).filter((r): r is string => !!r))].sort((a, b) =>
      a.localeCompare(b, "tr")
    )

    return NextResponse.json({
      rows: sessions.map((s) => {
        const last = lastBySession.get(s.id)
        return {
          id: s.id,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          room: s.room,
          topic: s.topic,
          topicSetByName: s.topicSetByName,
          topicSetAt: s.topicSetAt,
          updatedAt: s.updatedAt,
          teacher: s.teacher,
          group: {
            id: s.studyGroup.id,
            name: s.studyGroup.name,
            gradeLevels: s.studyGroup.gradeLevels,
            studentCount: s.studyGroup._count.students,
          },
          last: last ? { topic: last.topic, room: last.room, date: last.date.toISOString().slice(0, 10) } : null,
        }
      }),
      suggestions,
      rooms,
    })
  } catch (error) {
    console.error("[study-groups topics GET]", error)
    return NextResponse.json({ error: "ÖÇG konuları alınamadı" }, { status: 500 })
  }
}

/**
 * PATCH /api/study-groups/topics
 * body: { updates: [{ id, topic?, room? }] } — yalnızca konu ve derslik; gün/saat/öğretmen değişmediği
 * için çakışma kontrolü gerekmez. Hepsi tek işlemde yazılır (biri hatalıysa hiçbiri yazılmaz).
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "schedules", action: "edit" })
  if (!auth.ok) return auth.response
  try {
    const body = await request.json().catch(() => ({}))
    const raw: unknown[] = Array.isArray(body?.updates) ? body.updates : []
    if (raw.length === 0) return NextResponse.json({ error: "Değişiklik yok" }, { status: 400 })
    if (raw.length > MAX_UPDATES) return NextResponse.json({ error: "Çok fazla değişiklik" }, { status: 400 })

    const updates: { id: string; data: { topic?: string; room?: string | null } }[] = []
    for (const item of raw) {
      const u = (item ?? {}) as Record<string, unknown>
      const id = typeof u.id === "string" ? u.id.trim() : ""
      if (!id) return NextResponse.json({ error: "Geçersiz kayıt" }, { status: 400 })
      const data: { topic?: string; room?: string | null } = {}
      if (u.topic !== undefined) {
        const topic = String(u.topic ?? "").trim()
        if (!topic) return NextResponse.json({ error: "Konu boş bırakılamaz" }, { status: 400 })
        if (topic.length > 300) return NextResponse.json({ error: "Konu en fazla 300 karakter olabilir" }, { status: 400 })
        data.topic = topic
      }
      if (u.room !== undefined) {
        const room = typeof u.room === "string" ? u.room.trim() : ""
        data.room = room || null
      }
      if (Object.keys(data).length > 0) updates.push({ id, data })
    }
    if (updates.length === 0) return NextResponse.json({ error: "Değişiklik yok" }, { status: 400 })

    const current = await prisma.studyGroupSession.findMany({
      where: { id: { in: updates.map((u) => u.id) } },
      select: { id: true, topic: true },
    })
    if (current.length !== new Set(updates.map((u) => u.id)).size) {
      return NextResponse.json({ error: "Bazı atamalar bulunamadı; sayfayı yenileyin" }, { status: 404 })
    }

    // Biten etütleri eski konuyla geçmişe yaz (işlem açılmadan önce); işlem içindeki yazmalar bu
    // senkronu yeniden kullanır ya da en fazla kalan bekleme payı kadar bekler.
    const currentTopic = new Map(current.map((c) => [c.id, c.topic.trim()]))
    const author = topicAuthor(auth.value)
    await syncEtutHistoryBeforeWrite(prisma)
    // Şu an işlenen etüt eski konusuyla kayda geçer; yeni konu gelecek haftadan geçerli olur
    await snapshotRunningStudySessions(prisma, updates.map((u) => u.id)).catch((e) =>
      console.error("[study-groups topics PATCH] işlenen etüt kaydı yazılamadı", e)
    )
    await prisma.$transaction(
      async (tx) => {
        for (const u of updates) {
          // Konu değiştiyse kimin değiştirdiği kaydedilir (yalnızca derslik değişiminde dokunulmaz)
          const topicChanged = u.data.topic !== undefined && u.data.topic !== currentTopic.get(u.id)
          await tx.studyGroupSession.update({ where: { id: u.id }, data: topicChanged ? { ...u.data, ...author } : u.data })
        }
      },
      { maxWait: 10_000, timeout: 30_000 }
    )
    return NextResponse.json({ success: true, updated: updates.length })
  } catch (error) {
    console.error("[study-groups topics PATCH]", error)
    const detail = error instanceof Error ? error.message.split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 200) : undefined
    return NextResponse.json({ error: "Konular kaydedilemedi", detail }, { status: 500 })
  }
}
