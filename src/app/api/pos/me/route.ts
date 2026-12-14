import { NextResponse, type NextRequest } from "next/server"
import { posGuard } from "@/lib/wallet/http"
import { isWalletEnabled } from "@/lib/wallet/settings"

/** Kasa açılışında: bilgisayar hâlâ eşleşik mi, kasiyer kim ve neler yapabilir, modül açık mı */
export async function GET(request: NextRequest) {
  const guard = await posGuard(request)
  if (!guard.ok) return guard.response
  const { terminal } = guard
  let superAdminCashier = false
  let cashier: { id: string; name: string; canSell: boolean; canVoid: boolean; canEditProducts: boolean } | null = null
  if (request.headers.get("authorization")) {
    const withStaff = await posGuard(request, { cashier: { module: "wallet_pos", action: "view" } })
    if (withStaff.ok && withStaff.staff) {
      const s = withStaff.staff
      superAdminCashier = s.superAdmin
      cashier = {
        id: s.staffId,
        name: s.actor.name ?? "",
        canSell: await s.can("wallet_pos", "create"),
        canVoid: await s.can("wallet_pos", "edit"),
        canEditProducts: await s.can("wallet_products", "create"),
      }
    }
  }
  return NextResponse.json({
    terminal: { id: terminal.id, name: terminal.name, salePoint: terminal.salePoint },
    // Modül kapalıyken sistem yöneticisi kasiyer test için satış yapabilir
    enabled: (await isWalletEnabled()) || superAdminCashier,
    cashier,
  })
}
