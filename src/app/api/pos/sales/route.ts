import { NextResponse, type NextRequest } from "next/server"
import { jsonError, posGuard, readJson, str, walletErrorResponse } from "@/lib/wallet/http"
import { cardSnapshot } from "@/lib/wallet/pos"
import { toKurus } from "@/lib/wallet/money"
import { MAX_CART_LINES, normalizeCardUid } from "@/lib/wallet/rules"
import { chargeSale } from "@/lib/wallet/service"
import { notifySale } from "@/lib/wallet/notify"

type Body = { clientSaleId: string; cardUid: string; items: { productId: string; quantity: number }[] }

/**
 * Çevrimiçi satış ("Tamamla"). Fiyatlar sunucudaki üründen alınır; bakiye ve günlük limit aynı
 * veritabanı işleminde denetlenip düşülür. Aynı clientSaleId tekrar gelirse ikinci kez düşülmez.
 */
export async function POST(request: NextRequest) {
  const guard = await posGuard(request, { cashier: { module: "wallet_pos", action: "create" }, write: true })
  if (!guard.ok) return guard.response
  const body = await readJson<Body>(request)
  const items = Array.isArray(body.items) ? body.items : []
  if (!items.length) return jsonError("Sepet boş.", 400, { code: "EMPTY_CART" })
  if (items.length > MAX_CART_LINES) return jsonError("Sepette çok fazla satır var.", 400)
  try {
    const result = await chargeSale({
      salePointId: guard.terminal.salePointId,
      terminalId: guard.terminal.id,
      cashierId: guard.staff!.staffId,
      cardUid: str(body.cardUid, 64) ?? "",
      clientSaleId: str(body.clientSaleId, 100) ?? "",
      items: items.map((i) => ({ productId: typeof i.productId === "string" ? i.productId : null, quantity: Number(i.quantity) })),
      actor: guard.staff!.actor,
    })
    if (!result.duplicate) notifySale(result.sale, result.balanceKurus)
    const card = await cardSnapshot(normalizeCardUid(str(body.cardUid, 64) ?? ""), guard.terminal.salePointId)
    return NextResponse.json({
      saleId: result.sale.id,
      clientSaleId: result.sale.clientSaleId,
      totalKurus: toKurus(result.sale.total),
      balanceKurus: result.balanceKurus,
      remaining: card?.remaining ?? null,
      duplicate: result.duplicate,
    })
  } catch (error) {
    return walletErrorResponse(error, "pos sale")
  }
}

