import type { NextRequest } from "next/server"
import { handleBankReturn } from "@/lib/wallet/vpos/service"
import { resultPage } from "../result-page"

export const dynamic = "force-dynamic"

/**
 * POST /api/vpos/return — banka, ödeme sonucunu velinin tarayıcısı üzerinden buraya gönderir (başarılı ve başarısız).
 * Oturum istemez; güven imzadan (HASH) ve sipariş/tutar kontrolünden gelir.
 */
export async function POST(request: NextRequest) {
  let params: Record<string, string> = {}
  try {
    const form = await request.formData()
    for (const [k, v] of form.entries()) if (typeof v === "string") params[k] = v
  } catch {
    params = {}
  }
  try {
    const r = await handleBankReturn(params)
    return resultPage(r)
  } catch (error) {
    console.error("[vpos] dönüş işlenemedi", error)
    return resultPage(
      { status: "unknown", message: "Sonuç işlenirken bir sorun oluştu. Bakiye birkaç dakika içinde güncellenmezse okula başvurun.", returnUrl: null },
      500
    )
  }
}
