import { NextRequest, NextResponse } from "next/server"
import { timingSafeEqual } from "crypto"
import { runAttendanceReminders } from "@/lib/attendance/reminders"
import { resolveDutyEditor } from "@/lib/duties/access"

export const maxDuration = 60
export const dynamic = "force-dynamic"

function isCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  const header = request.headers.get("authorization") ?? ""
  if (!secret || !header.startsWith("Bearer ")) return false
  const a = Buffer.from(header.slice(7))
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Yoklama hatırlatması: ders bitiminden 10 dk sonra yoklaması alınmamış oturumların öğretmenine
 * bildirim + mobil push. Okul saatlerinde sık aralıkla çağrılır; her oturum için bir kez gönderir.
 * Yönetici yalnızca önizleme (dryRun=1) çalıştırabilir.
 */
export async function GET(request: NextRequest) {
  const dryRun = request.nextUrl.searchParams.get("dryRun") === "1"
  if (!isCron(request)) {
    const editor = await resolveDutyEditor(request)
    if (!editor || !dryRun) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  }
  try {
    return NextResponse.json(await runAttendanceReminders({ dryRun }))
  } catch (e) {
    console.error("[cron/attendance-reminders]", e)
    return NextResponse.json({ error: e instanceof Error ? e.message : "Çalıştırılamadı" }, { status: 500 })
  }
}
