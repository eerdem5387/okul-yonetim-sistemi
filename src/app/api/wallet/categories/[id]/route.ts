import { NextResponse, type NextRequest } from "next/server"
import { saveCategory } from "@/lib/wallet/catalog"
import { readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"

type Params = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet_products", "edit")
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ name: string; vatRate: number; isActive: boolean }>(request)
  try {
    await saveCategory({
      id,
      ...(body.name !== undefined ? { name: str(body.name, 80) ?? "" } : {}),
      ...(typeof body.vatRate === "number" ? { vatRate: body.vatRate } : {}),
      ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return walletErrorResponse(error, "update category")
  }
}
