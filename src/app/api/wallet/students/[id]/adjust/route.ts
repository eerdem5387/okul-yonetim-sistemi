import { NextResponse, type NextRequest } from "next/server"
import { jsonError, readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { toKurus } from "@/lib/wallet/money"
import { adjustBalance } from "@/lib/wallet/service"

type Params = { params: Promise<{ id: string }> }

/** Yetkili düzeltmesi (+/−), gerekçeyle. Yalnızca onay yetkisi olanlar. */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "approve", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<{ amount: string | number; direction: string; reason: string; idempotencyKey: string }>(request)
  let kurus: number
  try {
    kurus = toKurus(typeof body.amount === "number" ? body.amount : String(body.amount ?? ""))
  } catch {
    return jsonError("Tutar geçersiz.", 400)
  }
  if (kurus <= 0) return jsonError("Tutar sıfırdan büyük olmalı.", 400)
  if (body.direction !== "credit" && body.direction !== "debit") return jsonError("Ekleme mi çıkarma mı seçin.", 400)
  try {
    const result = await adjustBalance({
      studentId: id,
      amountKurus: body.direction === "debit" ? -kurus : kurus,
      reason: str(body.reason) ?? "",
      idempotencyKey: str(body.idempotencyKey, 100) ?? "",
      actor: auth.staff.actor,
    })
    return NextResponse.json({ balanceKurus: result.balanceKurus, duplicate: result.duplicate })
  } catch (error) {
    return walletErrorResponse(error, "adjust")
  }
}
