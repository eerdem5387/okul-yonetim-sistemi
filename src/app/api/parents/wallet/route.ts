import { NextResponse, type NextRequest } from "next/server"
import { parentWalletGuard, parentWalletSummary } from "@/lib/wallet/parent"
import { vposLimits } from "@/lib/wallet/vpos/service"

/**
 * GET /api/parents/wallet?studentId=
 * Velinin çocuğu için bakiye, kartla yükleme sınırları, bugünkü harcama, alan bazında limitler, kartlar ve bildirim tercihleri.
 */
export async function GET(request: NextRequest) {
  const studentId = new URL(request.url).searchParams.get("studentId")
  const guard = await parentWalletGuard(request, studentId)
  if (!guard.ok) return guard.response
  const [summary, cardTopUp] = await Promise.all([parentWalletSummary(guard.parentId, guard.studentId), vposLimits()])
  return NextResponse.json({ ...summary, cardTopUp })
}
