import { NextResponse, type NextRequest } from "next/server"
import { createProduct } from "@/lib/wallet/catalog"
import { jsonError, posGuard, readJson, str, walletErrorResponse } from "@/lib/wallet/http"

type Body = { name: string; priceKurus: number; categoryId: string | null; barcode: string | null }

/** Kasadan ürün tanımlama: yalnızca kasanın kendi alanına. Ürün tanımı para hareketi değildir. */
export async function POST(request: NextRequest) {
  const guard = await posGuard(request, { cashier: { module: "wallet_products", action: "create" } })
  if (!guard.ok) return guard.response
  const body = await readJson<Body>(request)
  if (!Number.isSafeInteger(body.priceKurus)) return jsonError("Fiyat geçersiz.", 400)
  try {
    const product = await createProduct({
      salePointId: guard.terminal.salePointId,
      name: str(body.name, 120) ?? "",
      priceKurus: body.priceKurus as number,
      categoryId: str(body.categoryId, 64),
      barcode: str(body.barcode, 64),
      createdById: guard.staff!.staffId,
    })
    return NextResponse.json({ id: product.id })
  } catch (error) {
    return walletErrorResponse(error, "pos create product")
  }
}
