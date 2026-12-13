import { NextResponse, type NextRequest } from "next/server"
import { readJson, walletErrorResponse } from "@/lib/wallet/http"
import { parentWalletGuard } from "@/lib/wallet/parent"
import { startVposTopUp } from "@/lib/wallet/vpos/service"

type Body = { studentId: string; amountKurus: number; idempotencyKey: string; returnUrl?: string }

/**
 * POST /api/parents/wallet/vpos/start
 * Kartla yükleme başlatır; dönen payUrl uygulamada sistem tarayıcısında açılır.
 */
export async function POST(request: NextRequest) {
  const body = await readJson<Body>(request)
  const guard = await parentWalletGuard(request, typeof body.studentId === "string" ? body.studentId : null)
  if (!guard.ok) return guard.response
  try {
    const r = await startVposTopUp({
      parentId: guard.parentId,
      studentId: guard.studentId,
      amountKurus: Number(body.amountKurus),
      idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : "",
      returnUrl: typeof body.returnUrl === "string" ? body.returnUrl : null,
    })
    return NextResponse.json(r)
  } catch (error) {
    return walletErrorResponse(error, "vpos start")
  }
}
