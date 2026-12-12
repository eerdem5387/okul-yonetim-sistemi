import { NextResponse, type NextRequest } from "next/server"
import { jsonError, readJson, str, walletErrorResponse, walletGuard } from "@/lib/wallet/http"
import { isCashSessionClosed } from "@/lib/wallet/cash"
import { istanbulDay } from "@/lib/wallet/day"
import { toKurus } from "@/lib/wallet/money"
import { createManualTopUp, MANUAL_CHANNELS, type ManualChannel } from "@/lib/wallet/service"
import { notifyTopUp } from "@/lib/wallet/notify"

type Params = { params: Promise<{ id: string }> }

type Body = {
  amount: string | number
  channel: string
  documentNo: string
  transactionDate: string
  note: string
  idempotencyKey: string
}

/** Öğrenci işleri elle yükleme. Onay sınırının üstü, yükleyenin onay yetkisi yoksa onaya düşer. */
export async function POST(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "create", { write: true })
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = await readJson<Body>(request)

  const channel = String(body.channel ?? "") as ManualChannel
  if (!MANUAL_CHANNELS.includes(channel)) return jsonError("Ödeme yöntemi seçin.", 400)
  let amountKurus: number
  try {
    amountKurus = toKurus(typeof body.amount === "number" ? body.amount : String(body.amount ?? ""))
  } catch {
    return jsonError("Tutar geçersiz.", 400)
  }
  const dateText = str(body.transactionDate, 40)
  const transactionDate = dateText ? new Date(dateText) : null
  if (transactionDate && Number.isNaN(transactionDate.getTime())) return jsonError("İşlem tarihi geçersiz.", 400)

  if (channel === "CASH" && (await isCashSessionClosed(auth.staff.staffId, istanbulDay(new Date()).key))) {
    return jsonError("Bugünün nakit kapanışını yaptınız; yeni nakit yükleme alınamaz.", 400)
  }

  try {
    const result = await createManualTopUp({
      studentId: id,
      amountKurus,
      channel,
      documentNo: str(body.documentNo, 100),
      transactionDate,
      note: str(body.note),
      idempotencyKey: str(body.idempotencyKey, 100) ?? "",
      actor: auth.staff.actor,
      canApprove: await auth.staff.can("wallet", "approve"),
    })
    if (!result.duplicate) notifyTopUp(result.topUp, result.balanceKurus)
    return NextResponse.json({
      topUpId: result.topUp.id,
      receiptNo: result.topUp.receiptNo,
      status: result.topUp.status,
      balanceKurus: result.balanceKurus,
      duplicate: result.duplicate,
    })
  } catch (error) {
    return walletErrorResponse(error, "manual topup")
  }
}
