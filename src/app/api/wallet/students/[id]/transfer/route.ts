import { NextResponse, type NextRequest } from "next/server"
import { jsonError, readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { toKurus } from "@/lib/wallet/money"
import { transferBetweenSiblings } from "@/lib/wallet/service"

type Params = { params: Promise<{ id: string }> }

/** Kardeşe bakiye aktarımı (aynı veliye bağlı öğrenciler) */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "edit", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ toStudentId: string; amount: string | number; note: string; idempotencyKey: string }>(request)
  let amountKurus: number
  try {
    amountKurus = toKurus(typeof body.amount === "number" ? body.amount : String(body.amount ?? ""))
  } catch {
    return jsonError("Tutar geçersiz.", 400)
  }
  try {
    const result = await transferBetweenSiblings({
      fromStudentId: id,
      toStudentId: str(body.toStudentId, 64) ?? "",
      amountKurus,
      note: str(body.note),
      idempotencyKey: str(body.idempotencyKey, 100) ?? "",
      actor: auth.staff.actor,
    })
    return NextResponse.json(result)
  } catch (error) {
    return walletErrorResponse(error, "transfer")
  }
}
