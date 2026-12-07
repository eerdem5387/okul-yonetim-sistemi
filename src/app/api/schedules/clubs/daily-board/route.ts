import { NextRequest, NextResponse } from "next/server"
import { requireSchoolScheduleRead } from "@/lib/schedules/read-access"
import { generateDailyClubBoardExcel } from "@/lib/clubs/daily-club-board-excel"

export const dynamic = "force-dynamic"

/** Dosya adında Türkçe karakter yerine ASCII (eski tarayıcılar için) */
function asciiSlug(value: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", Ö: "o", Ş: "s", Ü: "u" }
  return value
    .replace(/[çğıöşüÇĞİÖŞÜ]/g, (ch) => map[ch] ?? ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}

/**
 * GET /api/schedules/clubs/daily-board?day=3
 * Seçilen günün kulüp panosu (okul girişindeki ekran için): kulüp / öğretmen / derslik / öğrenciler.
 * day: 1 = Pazartesi … 7 = Pazar
 */
export async function GET(request: NextRequest) {
  const authGuard = await requireSchoolScheduleRead(request)
  if (!authGuard.ok) return authGuard.response

  const day = Number.parseInt(request.nextUrl.searchParams.get("day") ?? "", 10)
  if (!Number.isInteger(day) || day < 1 || day > 7) {
    return NextResponse.json({ error: "Geçerli bir gün seçiniz." }, { status: 400 })
  }

  try {
    const { buffer, dayName } = await generateDailyClubBoardExcel(day)
    const nice = `${dayName} Kulüp Programı.xlsx`
    const ascii = `${asciiSlug(dayName)}-kulup-programi.xlsx`
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nice)}`,
        "Cache-Control": "no-store",
      },
    })
  } catch (err) {
    console.error("[daily-club-board]", err)
    return NextResponse.json({ error: "Kulüp panosu oluşturulamadı." }, { status: 500 })
  }
}
