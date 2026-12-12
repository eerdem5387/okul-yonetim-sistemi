import { NextResponse, type NextRequest } from "next/server"
import { createProduct, listCatalog } from "@/lib/wallet/catalog"
import { jsonError, readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { parseAmountInput } from "@/lib/wallet/money"

/** GET ?salePointId= → alanın kategori ve ürünleri. Ürün tanımı para hareketi değildir; modül kapalıyken de hazırlanabilir. */
export async function GET(request: NextRequest) {
  const auth = await walletGuard(request, "wallet_products", "view")
  if (!auth.ok) return auth.response
  const salePointId = request.nextUrl.searchParams.get("salePointId")
  if (!salePointId) return jsonError("Alan seçin.", 400)
  return NextResponse.json(await listCatalog(salePointId))
}

type Body = { salePointId: string; name: string; price: string | number; categoryId: string | null; barcode: string | null }

export async function POST(request: NextRequest) {
  const auth = await walletGuard(request, "wallet_products", "create")
  if (!auth.ok) return auth.response
  const body = await readJson<Body>(request)
  const priceKurus =
    typeof body.price === "number" ? Math.round(body.price * 100) : parseAmountInput(String(body.price ?? ""))
  if (priceKurus === null) return jsonError("Fiyat geçersiz.", 400)
  try {
    const product = await createProduct({
      salePointId: str(body.salePointId, 64) ?? "",
      name: str(body.name, 120) ?? "",
      priceKurus,
      categoryId: str(body.categoryId, 64),
      barcode: str(body.barcode, 64),
      createdById: auth.staff.staffId,
    })
    return NextResponse.json({ id: product.id })
  } catch (error) {
    return walletErrorResponse(error, "create product")
  }
}
