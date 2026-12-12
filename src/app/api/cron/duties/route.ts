import { NextRequest, NextResponse } from "next/server"
import { timingSafeEqual } from "crypto"
import { pruneOldRecords, runDuties, type DutyRunMode } from "@/lib/duties/run"
import { resolveDutyEditor } from "@/lib/duties/access"
import { retryNoticeEmails } from "@/lib/email/notices"

export const maxDuration = 300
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
 * Vercel Cron: 17:30 (evening) ve 07:30 (morning), hafta içi.
 * Yönetici, Ayarlar'dan yalnızca önizleme (dryRun=1) çalıştırabilir.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const mode: DutyRunMode = sp.get("mode") === "morning" ? "morning" : "evening"
  const dryRun = sp.get("dryRun") === "1"
  const cron = isCron(request)
  if (!cron) {
    const editor = await resolveDutyEditor(request)
    if (!editor || !dryRun) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  }
  try {
    const result = await runDuties({ mode, dryRun })
    const pruned = cron && !dryRun && mode === "evening" ? await pruneOldRecords() : null
    const emails = cron && !dryRun ? await retryNoticeEmails().catch((e) => ({ error: String(e) })) : null
    return NextResponse.json({ ...result, pruned, emails })
  } catch (e) {
    console.error("[cron/duties]", e)
    return NextResponse.json({ error: e instanceof Error ? e.message : "Çalıştırılamadı" }, { status: 500 })
  }
}
