import { NextResponse, type NextRequest } from "next/server"
import { walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { approveTopUp } from "@/lib/wallet/service"
import { notifyTopUp } from "@/lib/wallet/notify"

type Params = { params: Promise<{ id: string }> }

/** Onay sınırını aşan yüklemeyi onaylar (yükleyen kişi kendi yüklemesini onaylayamaz) */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "approve", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  try {
    const result = await approveTopUp({ topUpId: id, actor: auth.staff.actor })
    notifyTopUp(result.topUp, result.balanceKurus)
    return NextResponse.json({ status: result.topUp.status, balanceKurus: result.balanceKurus })
  } catch (error) {
    return walletErrorResponse(error, "approve topup")
  }
}
