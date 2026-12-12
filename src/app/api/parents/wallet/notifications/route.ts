import { NextResponse, type NextRequest } from "next/server"
import { jsonError, readJson, walletErrorResponse } from "@/lib/wallet/http"
import { formatTL } from "@/lib/wallet/money"
import { LOW_BALANCE_MAX_KURUS, parentWalletGuard, parentWalletSummary, saveParentPrefs } from "@/lib/wallet/parent"
import { getOrCreateWallet } from "@/lib/wallet/service"

type Body = { studentId: string; notifyTopUp: boolean; notifyEachSale: boolean; lowBalanceKurus: number | null }

/** PUT /api/parents/wallet/notifications — bu çocuk için velinin bildirim tercihleri */
export async function PUT(request: NextRequest) {
  const body = await readJson<Body>(request)
  const guard = await parentWalletGuard(request, typeof body.studentId === "string" ? body.studentId : null)
  if (!guard.ok) return guard.response
  const low = body.lowBalanceKurus ?? null
  if (low !== null && (!Number.isSafeInteger(low) || low <= 0)) return jsonError("Bakiye sınırı geçersiz.", 400)
  if (low !== null && low > LOW_BALANCE_MAX_KURUS) {
    return jsonError(`Bakiye sınırı en fazla ${formatTL(LOW_BALANCE_MAX_KURUS)} olabilir.`, 400)
  }
  try {
    const wallet = await getOrCreateWallet(guard.studentId)
    await saveParentPrefs(guard.parentId, wallet.id, {
      notifyTopUp: body.notifyTopUp !== false,
      notifyEachSale: body.notifyEachSale === true,
      lowBalanceKurus: low,
    })
    return NextResponse.json(await parentWalletSummary(guard.parentId, guard.studentId))
  } catch (error) {
    return walletErrorResponse(error, "parent prefs")
  }
}
