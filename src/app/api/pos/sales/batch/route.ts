import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { isWalletError } from "@/lib/wallet/errors"
import { allSuperAdmins, jsonError, posGuard, readJson, str } from "@/lib/wallet/http"
import { chargeSale } from "@/lib/wallet/service"
import { notifySale } from "@/lib/wallet/notify"
import { isWalletEnabled } from "@/lib/wallet/settings"

const BATCH_MAX = 100

type OfflineItem = { productId: string | null; name: string; unitKurus: number; vatRate: number; quantity: number }
type OfflineSale = { clientSaleId: string; cardUid: string; soldAt: string; cashierId: string | null; items: OfflineItem[] }

/** Kalıcı hatalar: tekrar denemek sonucu değiştirmez; kasa satırı kuyruktan çıkarıp "reddedildi" listesine alır */
const PERMANENT = new Set(["CARD_NOT_FOUND", "INVALID_CARD_UID", "EMPTY_CART", "INVALID_ITEM", "INVALID_AMOUNT", "INVALID_KEY", "PRODUCT_NOT_FOUND"])

/**
 * İnternet kesikken kasada yapılmış satışların aktarımı. Satış kasada zaten olmuştur: bakiye ve
 * limit engellemez (bakiye eksiye düşebilir), fiyat kasadaki fiyattır. Her satış kendi anahtarıyla
 * tek kez yazılır; aynı paket tekrar gelirse "duplicate" döner.
 *
 * Yalnızca cihaz anahtarı istenir: kasiyerin oturumu bağlantı gelene kadar dolmuş olabilir.
 */
export async function POST(request: NextRequest) {
  const guard = await posGuard(request)
  if (!guard.ok) return guard.response
  const body = await readJson<{ sales: OfflineSale[] }>(request)
  const sales = Array.isArray(body.sales) ? body.sales : []
  if (!sales.length) return NextResponse.json({ results: [] })
  if (sales.length > BATCH_MAX) return jsonError(`Tek pakette en fazla ${BATCH_MAX} satış.`, 400)
  // Modül kapalıyken yalnızca sistem yöneticisinin kasada yaptığı test satışları aktarılır
  if (!(await isWalletEnabled())) {
    const ids = sales.map((s) => s.cashierId)
    if (ids.some((id) => typeof id !== "string") || !(await allSuperAdmins(ids as string[]))) {
      return jsonError("Kartlı ödeme modülü henüz kullanıma açılmadı.", 403, { code: "WALLET_DISABLED" })
    }
  }

  const cashierIds = [...new Set(sales.map((s) => s.cashierId).filter((id): id is string => typeof id === "string"))]
  const cashiers = cashierIds.length
    ? await prisma.staff.findMany({ where: { id: { in: cashierIds } }, select: { id: true, firstName: true, lastName: true } })
    : []
  const cashierName = new Map(cashiers.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()]))

  const results: { clientSaleId: string; status: "ok" | "duplicate" | "rejected" | "retry"; saleId?: string; error?: string }[] = []
  for (const sale of sales) {
    const clientSaleId = str(sale.clientSaleId, 100) ?? ""
    const cashierId = sale.cashierId && cashierName.has(sale.cashierId) ? sale.cashierId : null
    const soldAt = new Date(sale.soldAt)
    try {
      const items = (Array.isArray(sale.items) ? sale.items : []).map((i) => ({
        productId: typeof i.productId === "string" ? i.productId : null,
        name: String(i.name ?? "").slice(0, 120),
        unitKurus: Number(i.unitKurus),
        vatRate: Number(i.vatRate) || 0,
        quantity: Number(i.quantity),
      }))
      const r = await chargeSale({
        salePointId: guard.terminal.salePointId,
        terminalId: guard.terminal.id,
        cashierId,
        cardUid: str(sale.cardUid, 64) ?? "",
        clientSaleId,
        items,
        offline: true,
        soldAt: Number.isNaN(soldAt.getTime()) ? undefined : soldAt,
        actor: { id: guard.terminal.id, type: "terminal", name: `${guard.terminal.name}${cashierId ? ` · ${cashierName.get(cashierId)}` : ""}` },
      })
      if (!r.duplicate) notifySale(r.sale, r.balanceKurus)
      results.push({ clientSaleId, status: r.duplicate ? "duplicate" : "ok", saleId: r.sale.id })
    } catch (error) {
      if (isWalletError(error) && PERMANENT.has(error.code)) {
        results.push({ clientSaleId, status: "rejected", error: error.message })
      } else {
        if (!isWalletError(error)) console.error("[pos] offline sale", error)
        results.push({ clientSaleId, status: "retry", error: isWalletError(error) ? error.message : "Geçici hata" })
      }
    }
  }
  return NextResponse.json({ results })
}
