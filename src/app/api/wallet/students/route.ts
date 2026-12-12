import { NextResponse, type NextRequest } from "next/server"
import { walletGuard } from "@/lib/wallet/http"
import { listStudentWallets } from "@/lib/wallet/queries"

export async function GET(request: NextRequest) {
  const auth = await walletGuard(request, "wallet", "view")
  if (!auth.ok) return auth.response
  return NextResponse.json({ students: await listStudentWallets() })
}
