import { NextRequest, NextResponse } from "next/server"
import { requireSchoolScheduleRead } from "@/lib/schedules/read-access"
import { prisma } from "@/lib/prisma"
import { buildStudyGroupsWorkbook, studyGroupsExcelFilename } from "@/lib/schedules/study-groups-excel"

export const dynamic = "force-dynamic"

/**
 * POST /api/study-groups/export  { ids?: string[], note?: string }
 * Web ÖÇG panelindeki Excel'in sunucu tarafı karşılığı (mobil uygulama kullanır).
 * ids verilirse yalnızca o gruplar (filtrelenmiş görünüm), yoksa tüm aktif ÖÇG'ler.
 */
export async function POST(request: NextRequest) {
  const guard = await requireSchoolScheduleRead(request)
  if (!guard.ok) return guard.response
  try {
    const body = (await request.json().catch(() => ({}))) as { ids?: unknown; note?: unknown }
    const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x)).filter(Boolean) : null
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 200) : undefined

    const groups = await prisma.studyGroup.findMany({
      where: { isActive: true, ...(ids ? { id: { in: ids } } : {}) },
      select: {
        name: true,
        gradeLevels: true,
        notes: true,
        students: { select: { student: { select: { firstName: true, lastName: true, grade: true } } } },
        sessions: {
          where: { isActive: true },
          select: {
            dayOfWeek: true,
            startTime: true,
            endTime: true,
            room: true,
            topic: true,
            teacher: { select: { firstName: true, lastName: true } },
          },
        },
      },
    })
    if (groups.length === 0) {
      return NextResponse.json({ error: "İndirilecek ÖÇG yok" }, { status: 404 })
    }

    const wb = await buildStudyGroupsWorkbook(groups, note)
    const buffer = await wb.xlsx.writeBuffer()
    return new NextResponse(buffer as ArrayBuffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${studyGroupsExcelFilename()}"`,
      },
    })
  } catch (error) {
    console.error("[study-groups/export]", error)
    return NextResponse.json({ error: "Excel oluşturulamadı" }, { status: 500 })
  }
}
