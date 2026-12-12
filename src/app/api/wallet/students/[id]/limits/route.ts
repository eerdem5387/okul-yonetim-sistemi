import { NextResponse, type NextRequest } from "next/server"
import { jsonError, readJson, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { toKurus } from "@/lib/wallet/money"
import { setDailyLimit } from "@/lib/wallet/service"

type Params = { params: Promise<{ id: string }> }

/** Günlük limit: salePointId boş = toplam limit; amount boş = limiti kaldır */
export async function PUT(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "edit", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ salePointId: string | null; amount: string | number | null }>(request)
  let amountKurus: number | null = null
  if (body.amount !== null && body.amount !== undefined && body.amount !== "") {
    try {
      amountKurus = toKurus(typeof body.amount === "number" ? body.amount : String(body.amount))
    } catch {
      return jsonError("Limit tutarı geçersiz.", 400)
    }
  }
  try {
    await setDailyLimit({
      studentId: id,
      salePointId: typeof body.salePointId === "string" && body.salePointId ? body.salePointId : null,
      amountKurus,
      actor: auth.staff.actor,
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return walletErrorResponse(error, "set limit")
  }
}
