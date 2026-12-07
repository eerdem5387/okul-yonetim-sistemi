import { requireStaffAccess } from "@/lib/auth/api-guard"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  assertClubSlotFree,
  assertEtutSlot,
  resolveClubScheduleGradeLevels,
} from "@/lib/schedules/club-schedule"
import { assertNoGradeEtutExamConflict } from "@/lib/schedules/grade-etut-exams"
import { isStaffEligibleAsScheduleInstructor } from "@/lib/staff-counseling"

export const dynamic = "force-dynamic"

const scheduleInclude = {
  instructor: {
    select: { id: true, firstName: true, lastName: true, subject: true },
  },
  club: {
    select: {
      id: true,
      name: true,
      capacity: true,
      gradeLevels: true,
      instructorId: true,
      instructor: {
        select: { id: true, firstName: true, lastName: true, subject: true },
      },
      _count: { select: { selections: true } },
    },
  },
  clubGroup: {
    select: {
      id: true,
      name: true,
      _count: { select: { students: true } },
    },
  },
} as const

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authGuard = await requireStaffAccess(request, { module: "schedules", action: "edit" }, { module: "clubs", action: "edit" })
  if (!authGuard.ok) return authGuard.response
  try {
    const { id } = await context.params
    const existing = await prisma.clubSchedule.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "Kayıt bulunamadı" }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    let clubId = String(body.clubId ?? existing.clubId).trim()
    const clubGroupId =
      body.clubGroupId !== undefined
        ? body.clubGroupId
          ? String(body.clubGroupId).trim()
          : null
        : existing.clubGroupId

    if (clubGroupId) {
      const group = await prisma.clubGroup.findUnique({
        where: { id: clubGroupId },
        select: { id: true, clubId: true, isActive: true },
      })
      if (!group || !group.isActive) {
        return NextResponse.json({ error: "Kulüp grubu bulunamadı" }, { status: 404 })
      }
      clubId = group.clubId
    }

    const dayOfWeek = parseInt(String(body.dayOfWeek ?? existing.dayOfWeek), 10)
    const startTime = String(body.startTime ?? existing.startTime).trim()
    const endTime = String(body.endTime ?? existing.endTime).trim()
    const room =
      body.room !== undefined
        ? typeof body.room === "string"
          ? body.room.trim() || null
          : null
        : existing.room
    const notes =
      body.notes !== undefined
        ? typeof body.notes === "string"
          ? body.notes.trim() || null
          : null
        : existing.notes
    const hasInstructor = Object.prototype.hasOwnProperty.call(body, "instructorId")
    const instructorId = hasInstructor
      ? body.instructorId
        ? String(body.instructorId).trim()
        : null
      : undefined

    if (instructorId) {
      const teacher = await prisma.staff.findUnique({ where: { id: instructorId } })
      if (!teacher || !isStaffEligibleAsScheduleInstructor(teacher.department)) {
        return NextResponse.json(
          { error: "Geçerli bir öğretmen veya rehberlik personeli seçiniz" },
          { status: 400 }
        )
      }
    }

    const etutErr = await assertEtutSlot(startTime, endTime)
    if (etutErr) {
      return NextResponse.json({ error: etutErr }, { status: 400 })
    }

    const gradeLevels = await resolveClubScheduleGradeLevels({ clubId, clubGroupId })
    const denemeErr = await assertNoGradeEtutExamConflict({
      gradeLevels,
      dayOfWeek,
      startTime,
      endTime,
    })
    if (denemeErr) {
      return NextResponse.json({ error: denemeErr }, { status: 400 })
    }

    const freeErr = await assertClubSlotFree({
      clubId,
      clubGroupId,
      dayOfWeek,
      startTime,
      endTime,
      excludeId: id,
      instructorIdOverride: hasInstructor
        ? instructorId
        : existing.instructorId ?? undefined,
    })
    if (freeErr) {
      return NextResponse.json({ error: freeErr }, { status: 400 })
    }

    const row = await prisma.$transaction(async (tx) => {
      if (hasInstructor && !clubGroupId) {
        await tx.club.update({
          where: { id: clubId },
          data: { instructorId },
        })
      }
      return tx.clubSchedule.update({
        where: { id },
        data: {
          clubId,
          clubGroupId,
          dayOfWeek,
          startTime,
          endTime,
          room,
          notes,
          ...(hasInstructor ? { instructorId } : {}),
        },
        include: scheduleInclude,
      })
    })

    return NextResponse.json({ success: true, schedule: row })
  } catch (error) {
    console.error("Error updating club schedule:", error)
    return NextResponse.json({ error: "Güncellenemedi" }, { status: 500 })
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authGuard = await requireStaffAccess(_request, { module: "schedules", action: "delete" }, { module: "clubs", action: "edit" }, { module: "clubs", action: "delete" })
  if (!authGuard.ok) return authGuard.response
  try {
    const { id } = await context.params
    const existing = await prisma.clubSchedule.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "Kayıt bulunamadı" }, { status: 404 })
    }
    await prisma.clubSchedule.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting club schedule:", error)
    return NextResponse.json({ error: "Silinemedi" }, { status: 500 })
  }
}
