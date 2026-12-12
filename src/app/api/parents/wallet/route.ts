import { NextResponse, type NextRequest } from "next/server"
import { parentWalletGuard, parentWalletSummary } from "@/lib/wallet/parent"

/**
 * GET /api/parents/wallet?studentId=
 * Velinin çocuğu için bakiye, bugünkü harcama, alan bazında limitler, kartlar ve bildirim tercihleri.
 */
export async function GET(request: NextRequest) {
  const studentId = new URL(request.url).searchParams.get("studentId")
  const guard = await parentWalletGuard(request, studentId)
  if (!guard.ok) return guard.response
  return NextResponse.json(await parentWalletSummary(guard.parentId, guard.studentId))
}
