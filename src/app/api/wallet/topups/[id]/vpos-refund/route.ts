import { NextResponse, type NextRequest } from "next/server"
import { readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { refundVposTopUp } from "@/lib/wallet/vpos/service"

type Params = { params: Promise<{ id: string }> }

/** Kartla yapılmış yüklemeyi bankadan iade eder (aynı gün iptal, sonrası iade). Onay yetkisi gerekir. */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "approve", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ reason: string }>(request)
  try {
    const r = await refundVposTopUp({ topUpId: id, reason: str(body.reason, 300) ?? "", actor: auth.staff.actor })
    return NextResponse.json({ status: r.topUp.status, balanceKurus: r.balanceKurus })
  } catch (error) {
    return walletErrorResponse(error, "vpos refund")
  }
}
