import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { voidTopUp } from "@/lib/wallet/service"

type Params = { params: Promise<{ id: string }> }

/**
 * Yüklemeyi iptal eder. Yükleyen kişi aynı gün kendi yüklemesini iptal edebilir;
 * başkasının yüklemesi, geçmiş gün veya kapanışı yapılmış nakit için onay yetkisi gerekir.
 */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "create", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ reason: string }>(request)
  const canApprove = await auth.staff.can("wallet", "approve")
  if (!canApprove) {
    const topUp = await prisma.topUp.findUnique({ where: { id }, select: { staffId: true } })
    if (!topUp) return jsonError("Yükleme bulunamadı.", 404)
    if (topUp.staffId !== auth.staff.staffId) {
      return jsonError("Başkasının yaptığı yüklemeyi yalnızca onay yetkisi olan iptal edebilir.", 403)
    }
  }
  try {
    const result = await voidTopUp({
      topUpId: id,
      reason: str(body.reason) ?? "",
      actor: auth.staff.actor,
      canVoidPastDay: canApprove,
    })
    return NextResponse.json({ status: result.topUp.status, balanceKurus: result.balanceKurus })
  } catch (error) {
    return walletErrorResponse(error, "void topup")
  }
}
