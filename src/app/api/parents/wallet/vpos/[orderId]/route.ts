import { NextResponse, type NextRequest } from "next/server"
import { resolveParentSession, unauthorizedResponse } from "@/lib/auth/api-guard"
import { jsonError } from "@/lib/wallet/http"
import { vposStatusFor } from "@/lib/wallet/vpos/service"

type Params = { params: Promise<{ orderId: string }> }

/** GET /api/parents/wallet/vpos/<sipariş> — uygulama ödeme dönüşünde sonucu sorar */
export async function GET(request: NextRequest, context: Params) {
  const session = await resolveParentSession(request)
  if (!session) return unauthorizedResponse()
  const { orderId } = await context.params
  const r = await vposStatusFor(orderId, session.studentIds)
  if (!r) return jsonError("Ödeme bulunamadı.", 404)
  return NextResponse.json(r)
}
