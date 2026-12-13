import type { NextRequest } from "next/server"
import { autoSubmitHtml } from "@/lib/wallet/vpos/asseco"
import { paymentFormFor } from "@/lib/wallet/vpos/service"
import { resultPage } from "../../result-page"

type Params = { params: Promise<{ orderId: string }> }

export const dynamic = "force-dynamic"

/**
 * GET /api/vpos/pay/<sipariş> — sistem tarayıcısında açılır, formu bankanın ödeme sayfasına gönderir.
 * Oturum istemez: sipariş numarası tahmin edilemez, yalnızca 30 dakika ve bir kez (bekleyen sipariş) geçerlidir;
 * sayfada kart ya da kişi bilgisi yoktur.
 */
export async function GET(_request: NextRequest, context: Params) {
  const { orderId } = await context.params
  try {
    const form = /^[A-Z0-9]{8,64}$/.test(orderId) ? await paymentFormFor(orderId) : null
    if (!form) {
      return resultPage({ status: "failed", message: "Bu ödeme bağlantısının süresi dolmuş ya da ödeme tamamlanmış. Uygulamadan yeniden başlatın.", returnUrl: null }, 410)
    }
    return new Response(autoSubmitHtml(form), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    })
  } catch {
    return resultPage({ status: "failed", message: "Kartla yükleme şu an kullanılamıyor.", returnUrl: null }, 503)
  }
}
