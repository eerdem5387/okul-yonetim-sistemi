import { NextResponse, type NextRequest } from "next/server"
import { parentWalletGuard, parentWalletHistory } from "@/lib/wallet/parent"

/** GET /api/parents/wallet/history?studentId=&days=30 — gün gün harcama ve yüklemeler (en fazla 92 gün) */
export async function GET(request: NextRequest) {
  const params = new URL(request.url).searchParams
  const guard = await parentWalletGuard(request, params.get("studentId"))
  if (!guard.ok) return guard.response
  const days = Number(params.get("days") ?? 30)
  return NextResponse.json({ days: await parentWalletHistory(guard.studentId, days) })
}
