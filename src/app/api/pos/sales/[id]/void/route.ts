import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, posGuard, readJson, str, walletErrorResponse } from "@/lib/wallet/http"
import { POS_VOID_WINDOW_MS } from "@/lib/wallet/pos"
import { voidSale } from "@/lib/wallet/service"

type Params = { params: Promise<{ id: string }> }

/**
 * Kasadan satış iptali: yalnızca bu kasada yapılmış ve en fazla 10 dakika önceki satış.
 * Daha eskisini öğrenci işleri panelden iptal eder. [id] = kasanın satış numarası (clientSaleId).
 */
export async function POST(request: NextRequest, context: Params) {
  const guard = await posGuard(request, { cashier: { module: "wallet_pos", action: "edit" }, write: true })
  if (!guard.ok) return guard.response
  const { id } = await context.params
  const body = await readJson<{ reason: string }>(request)
  const sale = await prisma.sale.findUnique({
    where: { clientSaleId: id },
    select: { id: true, terminalId: true, soldAt: true, status: true },
  })
  if (!sale) return jsonError("Satış bulunamadı (henüz sunucuya gönderilmemiş olabilir).", 404, { code: "SALE_NOT_FOUND" })
  if (sale.terminalId !== guard.terminal.id) return jsonError("Bu satış başka bir kasada yapılmış.", 403)
  if (Date.now() - sale.soldAt.getTime() > POS_VOID_WINDOW_MS) {
    return jsonError("Satışın üzerinden 10 dakikadan fazla geçti; iptali öğrenci işleri yapar.", 403, { code: "VOID_WINDOW_PASSED" })
  }
  try {
    const result = await voidSale({
      saleId: sale.id,
      reason: str(body.reason, 300) ?? "Kasadan iptal",
      actor: guard.staff!.actor,
    })
    return NextResponse.json({ status: result.sale.status, balanceKurus: result.balanceKurus })
  } catch (error) {
    return walletErrorResponse(error, "pos void")
  }
}
