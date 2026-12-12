import { NextResponse, type NextRequest } from "next/server"
import { saveCategory } from "@/lib/wallet/catalog"
import { readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"

export async function POST(request: NextRequest) {
  const auth = await walletGuard(request, "wallet_products", "create")
  if (!auth.ok) return auth.response
  const body = await readJson<{ salePointId: string; name: string; vatRate: number }>(request)
  try {
    const category = await saveCategory({
      salePointId: str(body.salePointId, 64) ?? undefined,
      name: str(body.name, 80) ?? "",
      vatRate: typeof body.vatRate === "number" ? body.vatRate : 0,
    })
    return NextResponse.json({ id: category.id })
  } catch (error) {
    return walletErrorResponse(error, "create category")
  }
}
