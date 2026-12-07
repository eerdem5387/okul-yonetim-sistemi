import { requireStaffAccess } from "@/lib/auth/api-guard"
import { resolveScheduleReader } from "@/lib/schedules/read-access"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  assertEtutSlotTimes,
  listGradeEtutExams,
} from "@/lib/schedules/grade-etut-exams"
import { DENEME_SINAVI_SUBJECT, normalizeTime } from "@/lib/schedules/lesson-slots"
import { loadEtutSlots } from "@/lib/schedules/club-schedule"

export const dynamic = "force-dynamic"

/** GET /api/schedules/grade-etut-exams */
export async function GET(request: NextRequest) {
  const authGuard = await resolveScheduleReader(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const [exams, etutSlots] = await Promise.all([
      listGradeEtutExams(),
      loadEtutSlots(),
    ])
    if (authGuard.value.ownOnly) {
      const me = authGuard.value.actor.staffId
      return NextResponse.json({ exams: exams.filter((e) => e.proctors.some((p) => p.teacherId === me)), etutSlots })
    }
    return NextResponse.json({ exams, etutSlots })
  } catch (error) {
    console.error("[grade-etut-exams GET]", error)
    return NextResponse.json({ error: "Deneme programı alınamadı" }, { status: 500 })
  }
}

type SlotBody = { startTime: string; endTime: string }
type Proctor = { teacherId: string; room: string | null }

type BlockInput = {
  grade: number
  dayOfWeek: number
  title: string
  notes: string | null
  slots: SlotBody[]
  /** undefined → öğretmen atamalarına dokunma */
  proctors: Proctor[] | undefined
}

class InputError extends Error {}

/** İstek gövdesinden deneme bloğunu doğrular; hatalı girdide InputError fırlatır. */
async function parseBlock(body: Record<string, unknown>): Promise<BlockInput> {
  const grade = Number(body.grade)
  const dayOfWeek = Number(body.dayOfWeek)
  const title =
    typeof body.title === "string" && body.title.trim() ? body.title.trim() : DENEME_SINAVI_SUBJECT
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null

  if (!Number.isInteger(grade) || grade < 5 || grade > 12) {
    throw new InputError("Sınıf düzeyi 5–12 olmalı")
  }
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 5) {
    throw new InputError("Gün Pazartesi–Cuma (1–5) olmalı")
  }

  let slots: SlotBody[] = Array.isArray(body.slots)
    ? (body.slots as SlotBody[]).map((s) => ({
        startTime: normalizeTime(String(s?.startTime ?? "")),
        endTime: normalizeTime(String(s?.endTime ?? "")),
      }))
    : []

  if (body.allEtutSlots === true || slots.length === 0) {
    const etuts = await loadEtutSlots()
    if (etuts.length === 0) throw new InputError("Önce Ders saatleri’nde etüt satırı tanımlayın.")
    // Band’a göre filtrele: ortaokul 5–8, lise 9–12
    const band = grade <= 8 ? "ortaokul" : "lise"
    const bandSlots = etuts.filter((e) => e.band === band)
    const source = bandSlots.length > 0 ? bandSlots : etuts
    slots = source.map((e) => ({ startTime: normalizeTime(e.startTime), endTime: normalizeTime(e.endTime) }))
  }

  const seen = new Set<string>()
  slots = slots.filter((s) => {
    const key = `${s.startTime}|${s.endTime}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (slots.length === 0) throw new InputError("En az bir etüt saati gerekli")

  for (const slot of slots) {
    if (!slot.startTime || !slot.endTime) throw new InputError("Saat bilgisi eksik")
    const etutErr = await assertEtutSlotTimes(slot.startTime, slot.endTime)
    if (etutErr) throw new InputError(etutErr)
  }

  let proctors: Proctor[] | undefined
  if (Array.isArray(body.proctors)) {
    const byTeacher = new Map<string, Proctor>()
    for (const raw of body.proctors as Array<Record<string, unknown>>) {
      const teacherId = typeof raw?.teacherId === "string" ? raw.teacherId.trim() : ""
      if (!teacherId) continue
      const room = typeof raw.room === "string" && raw.room.trim() ? raw.room.trim() : null
      byTeacher.set(teacherId, { teacherId, room })
    }
    proctors = [...byTeacher.values()]
    if (proctors.length > 0) {
      const found = await prisma.staff.count({ where: { id: { in: proctors.map((p) => p.teacherId) } } })
      if (found !== proctors.length) throw new InputError("Seçilen öğretmenlerden biri bulunamadı")
    }
  }

  return { grade, dayOfWeek, title, notes, slots, proctors }
}

/** Bloğun saatlerini yazar; proctors verilmişse her saatin öğretmen atamalarını onunla değiştirir. */
async function writeBlock(input: BlockInput, removeIds: string[] = []) {
  return prisma.$transaction(async (tx) => {
    if (removeIds.length > 0) {
      await tx.gradeEtutExam.deleteMany({ where: { id: { in: removeIds } } })
    }
    const rows = []
    for (const slot of input.slots) {
      const row = await tx.gradeEtutExam.upsert({
        where: {
          grade_dayOfWeek_startTime_endTime: {
            grade: input.grade,
            dayOfWeek: input.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
          },
        },
        create: {
          grade: input.grade,
          dayOfWeek: input.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          title: input.title,
          notes: input.notes,
          isActive: true,
        },
        update: { title: input.title, notes: input.notes, isActive: true },
      })
      if (input.proctors) {
        await tx.gradeEtutExamProctor.deleteMany({ where: { examId: row.id } })
        if (input.proctors.length > 0) {
          await tx.gradeEtutExamProctor.createMany({
            data: input.proctors.map((p) => ({ examId: row.id, teacherId: p.teacherId, room: p.room })),
          })
        }
      }
      rows.push(row)
    }
    return rows
  })
}

/**
 * POST /api/schedules/grade-etut-exams
 * { grade, dayOfWeek, slots?: [{startTime,endTime}], allEtutSlots?: boolean, title?, notes?,
 *   proctors?: [{teacherId, room?}] }
 * allEtutSlots=true → o günün tüm etüt saatlerine deneme yazar.
 */
export async function POST(request: NextRequest) {
  const authGuard = await requireStaffAccess(request, { module: "schedules", action: "create" })
  if (!authGuard.ok) return authGuard.response
  try {
    const input = await parseBlock(await request.json())
    const created = await writeBlock(input)
    return NextResponse.json({ exams: created }, { status: 201 })
  } catch (error) {
    if (error instanceof InputError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error("[grade-etut-exams POST]", error)
    return NextResponse.json({ error: "Deneme kaydedilemedi" }, { status: 500 })
  }
}

/**
 * PUT /api/schedules/grade-etut-exams
 * Mevcut bir bloğu (düzey + gün) düzenler: { original: {grade, dayOfWeek}, ...POST alanları }.
 * Yeni seçimde olmayan eski saatler silinir; düzey/gün değiştirilebilir.
 */
export async function PUT(request: NextRequest) {
  const authGuard = await requireStaffAccess(request, { module: "schedules", action: "edit" })
  if (!authGuard.ok) return authGuard.response
  try {
    const body = await request.json()
    const original = body?.original as { grade?: unknown; dayOfWeek?: unknown } | undefined
    const origGrade = Number(original?.grade)
    const origDay = Number(original?.dayOfWeek)
    if (!Number.isInteger(origGrade) || !Number.isInteger(origDay)) {
      return NextResponse.json({ error: "Düzenlenecek blok belirtilmedi" }, { status: 400 })
    }
    const input = await parseBlock(body)
    const existing = await prisma.gradeEtutExam.findMany({
      where: { grade: origGrade, dayOfWeek: origDay },
      select: { id: true, grade: true, dayOfWeek: true, startTime: true, endTime: true },
    })
    if (existing.length === 0) {
      return NextResponse.json({ error: "Blok bulunamadı; liste yenilenmiş olabilir." }, { status: 404 })
    }
    const keep = new Set(input.slots.map((s) => `${input.grade}|${input.dayOfWeek}|${s.startTime}|${s.endTime}`))
    const removeIds = existing
      .filter((e) => !keep.has(`${e.grade}|${e.dayOfWeek}|${normalizeTime(e.startTime)}|${normalizeTime(e.endTime)}`))
      .map((e) => e.id)
    const rows = await writeBlock(input, removeIds)
    return NextResponse.json({ exams: rows })
  } catch (error) {
    if (error instanceof InputError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error("[grade-etut-exams PUT]", error)
    return NextResponse.json({ error: "Deneme güncellenemedi" }, { status: 500 })
  }
}
