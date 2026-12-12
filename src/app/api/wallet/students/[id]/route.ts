import { NextResponse, type NextRequest } from "next/server"
import { jsonError, walletGuard } from "@/lib/wallet/http"
import { getStudentWalletDetail } from "@/lib/wallet/queries"

type Params = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Params) {
  const auth = await walletGuard(request, "wallet", "view")
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const detail = await getStudentWalletDetail(id)
  if (!detail) return jsonError("Öğrenci bulunamadı.", 404)
  return NextResponse.json(detail)
}
