import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { updateProduct } from "@/lib/wallet/catalog"
import { jsonError, posGuard, readJson, str, walletErrorResponse } from "@/lib/wallet/http"

type Params = { params: Promise<{ id: string }> }

type Body = { name: string; priceKurus: number; categoryId: string | null; barcode: string | null; isActive: boolean; sortOrder: number }

/** Kasadan ürün düzenleme (fiyat, ad, barkod, satışta/değil, sıra): yalnızca kasanın alanındaki ürün */
export async function PATCH(request: NextRequest, context: Params) {
  const guard = await posGuard(request, { cashier: { module: "wallet_products", action: "edit" } })
  if (!guard.ok) return guard.response
  const { id } = await context.params
  const product = await prisma.product.findUnique({ where: { id }, select: { salePointId: true } })
  if (!product || product.salePointId !== guard.terminal.salePointId) return jsonError("Ürün bu alanda değil.", 404)
  const body = await readJson<Body>(request)
  if (body.priceKurus !== undefined && !Number.isSafeInteger(body.priceKurus)) return jsonError("Fiyat geçersiz.", 400)
  try {
    await updateProduct(id, {
      ...(body.name !== undefined ? { name: String(body.name) } : {}),
      ...(body.priceKurus !== undefined ? { priceKurus: body.priceKurus } : {}),
      ...(body.categoryId !== undefined ? { categoryId: str(body.categoryId, 64) } : {}),
      ...(body.barcode !== undefined ? { barcode: str(body.barcode, 64) } : {}),
      ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
      ...(Number.isSafeInteger(body.sortOrder) ? { sortOrder: body.sortOrder } : {}),
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return walletErrorResponse(error, "pos update product")
  }
}
