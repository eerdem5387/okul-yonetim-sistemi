import { NextRequest, NextResponse } from "next/server"
import { resolveActorWithPermission } from "@/lib/permissions"
import { istanbulToday, isValidDateStr } from "@/lib/attendance/reports"
import { buildDailyAttendanceWorkbook, parseDailySheetType } from "@/lib/attendance/daily-sheet"

export const dynamic = "force-dynamic"

/**
 * GET /api/attendance/reports/export?date=YYYY-MM-DD&type=ETUT|CLASS
 * Seçilen günün yoklama listesi: her ÖÇG / kulüp (ya da ders) bir sütun, altında öğrenciler ve durumları.
 */
export async function GET(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "attendance_reports", "export")
  if (!actor) {
    return NextResponse.json({ error: "Excel indirme yetkiniz yok" }, { status: 403 })
  }

  const sp = request.nextUrl.searchParams
  const date = sp.get("date")
  if (!isValidDateStr(date)) {
    return NextResponse.json({ error: "Gün seçiniz (YYYY-MM-DD)" }, { status: 400 })
  }
  if (date > istanbulToday()) {
    return NextResponse.json({ error: "İleri bir tarih için yoklama listesi alınamaz" }, { status: 400 })
  }

  try {
    const { buffer, filename, asciiFilename, sessionCount } = await buildDailyAttendanceWorkbook({
      date,
      type: parseDailySheetType(sp.get("type")),
    })
    if (sessionCount === 0) {
      return NextResponse.json({ error: "Seçilen gün için program bulunamadı (tatil veya hafta sonu olabilir)" }, { status: 404 })
    }
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("Error exporting daily attendance sheet:", error)
    return NextResponse.json({ error: "Excel dosyası hazırlanamadı" }, { status: 500 })
  }
}
