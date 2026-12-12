import { NextResponse, type NextRequest } from "next/server"
import { deleteProduct, updateProduct } from "@/lib/wallet/catalog"
import { jsonError, readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { parseAmountInput } from "@/lib/wallet/money"

type Params = { params: Promise<{ id: string }> }

type Body = { name: string; price: string | number; categoryId: string | null; barcode: string | null; isActive: boolean }

export async function PATCH(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet_products", "edit")
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<Body>(request)
  let priceKurus: number | undefined
  if (body.price !== undefined) {
    const k = typeof body.price === "number" ? Math.round(body.price * 100) : parseAmountInput(String(body.price))
    if (k === null) return jsonError("Fiyat geçersiz.", 400)
    priceKurus = k
  }
  try {
    await updateProduct(id, {
      ...(body.name !== undefined ? { name: String(body.name) } : {}),
      ...(priceKurus !== undefined ? { priceKurus } : {}),
      ...(body.categoryId !== undefined ? { categoryId: str(body.categoryId, 64) } : {}),
      ...(body.barcode !== undefined ? { barcode: str(body.barcode, 64) } : {}),
      ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return walletErrorResponse(error, "update product")
  }
}

export async function DELETE(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet_products", "delete")
  if (!auth.ok) return auth.response
  const { id } = await context.params
  try {
    return NextResponse.json({ result: await deleteProduct(id) })
  } catch (error) {
    return walletErrorResponse(error, "delete product")
  }
}
