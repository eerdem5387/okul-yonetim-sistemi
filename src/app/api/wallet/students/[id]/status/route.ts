import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, readJson, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { getOrCreateWallet } from "@/lib/wallet/service"

type Params = { params: Promise<{ id: string }> }

/** Cüzdanı dondur / aç. Dondurulmuş cüzdanla kasada harcama ve yükleme yapılamaz; bakiye korunur. */
export async function PATCH(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "edit")
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ frozen: boolean }>(request)
  if (typeof body.frozen !== "boolean") return jsonError("Geçersiz istek.", 400)
  try {
    const wallet = await getOrCreateWallet(id)
    if (wallet.status === "CLOSED") return jsonError("Kapatılmış cüzdan değiştirilemez.", 400)
    const updated = await prisma.wallet.update({
      where: { id: wallet.id },
      data: { status: body.frozen ? "FROZEN" : "ACTIVE" },
      select: { status: true },
    })
    return NextResponse.json(updated)
  } catch (error) {
    return walletErrorResponse(error, "wallet status")
  }
}
