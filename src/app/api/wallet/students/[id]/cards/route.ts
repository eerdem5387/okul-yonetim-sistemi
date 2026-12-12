import { NextResponse, type NextRequest } from "next/server"
import { assignCard } from "@/lib/wallet/cards"
import { readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"

type Params = { params: Promise<{ id: string }> }

/** Kart tanımla: okuyucu USB klavye gibi yazar; numara normalize edilir */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "edit", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ uid: string }>(request)
  try {
    const card = await assignCard({ studentId: id, rawUid: str(body.uid, 64) ?? "", actor: auth.staff.actor })
    return NextResponse.json({ card })
  } catch (error) {
    return walletErrorResponse(error, "assign card")
  }
}
