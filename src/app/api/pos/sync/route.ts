import { NextResponse, type NextRequest } from "next/server"
import { posGuard } from "@/lib/wallet/http"
import { syncPayload } from "@/lib/wallet/pos"

/** Kasanın yerel önbelleği. since: önceki yanıtın serverTime değeri (yoksa tam liste). */
export async function GET(request: NextRequest) {
  const guard = await posGuard(request)
  if (!guard.ok) return guard.response
  const sinceText = request.nextUrl.searchParams.get("since")
  const parsed = sinceText ? new Date(sinceText) : null
  // İşlem sırasında yazılıp sonradan onaylanan kayıtlar kaçmasın: iki dakikalık örtüşme
  const since = parsed && !Number.isNaN(parsed.getTime()) ? new Date(parsed.getTime() - 2 * 60_000) : null
  return NextResponse.json(await syncPayload(guard.terminal, since))
}
