import { NextResponse, type NextRequest } from "next/server"
import { jsonError, posGuard, str } from "@/lib/wallet/http"
import { cardSnapshot } from "@/lib/wallet/pos"
import { normalizeCardUid } from "@/lib/wallet/rules"

/** Kart okutulunca: öğrenci, bakiye ve bu alandaki kalan günlük limit (sunucudaki güncel hal) */
export async function GET(request: NextRequest) {
  const guard = await posGuard(request, { cashier: { module: "wallet_pos", action: "view" } })
  if (!guard.ok) return guard.response
  let uid: string
  try {
    uid = normalizeCardUid(str(request.nextUrl.searchParams.get("uid"), 64) ?? "")
  } catch {
    return jsonError("Kart numarası okunamadı.", 400, { code: "INVALID_CARD_UID" })
  }
  const snapshot = await cardSnapshot(uid, guard.terminal.salePointId)
  if (!snapshot) return jsonError("Bu kart hiçbir öğrenciye tanımlı değil.", 404, { code: "CARD_NOT_FOUND" })
  return NextResponse.json({ uid, ...snapshot })
}
