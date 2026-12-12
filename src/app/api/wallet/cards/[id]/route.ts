import { NextResponse, type NextRequest } from "next/server"
import { blockCard } from "@/lib/wallet/cards"
import { jsonError, readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"

type Params = { params: Promise<{ id: string }> }

/** Kartı kayıp veya iptal olarak işaretler; kart o andan sonra kasada çalışmaz */
export async function PATCH(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "edit")
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ status: string; reason: string }>(request)
  if (body.status !== "LOST" && body.status !== "CANCELLED") return jsonError("Geçersiz kart durumu.", 400)
  try {
    const card = await blockCard({ cardId: id, status: body.status, reason: str(body.reason), actor: auth.staff.actor })
    return NextResponse.json({ card })
  } catch (error) {
    return walletErrorResponse(error, "block card")
  }
}
