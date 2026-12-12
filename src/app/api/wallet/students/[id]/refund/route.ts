import { NextResponse, type NextRequest } from "next/server"
import { readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { toKurus } from "@/lib/wallet/money"
import { refundAndCloseWallet } from "@/lib/wallet/service"

type Params = { params: Promise<{ id: string }> }

/** Kalan bakiyeyi iade edip cüzdanı kapatır (okuldan ayrılan öğrenci). Yalnızca onay yetkisi. */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "approve", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ note: string }>(request)
  try {
    const result = await refundAndCloseWallet({ studentId: id, note: str(body.note) ?? "", actor: auth.staff.actor })
    return NextResponse.json({ refundedKurus: result.entry ? -toKurus(result.entry.amount) : 0 })
  } catch (error) {
    return walletErrorResponse(error, "refund")
  }
}
