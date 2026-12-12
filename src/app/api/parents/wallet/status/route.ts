import { NextResponse, type NextRequest } from "next/server"
import { resolveParentSession, unauthorizedResponse } from "@/lib/auth/api-guard"
import { isWalletEnabled } from "@/lib/wallet/settings"

/** GET /api/parents/wallet/status — veli uygulaması "Cüzdan" sekmesini yalnızca modül açıkken gösterir */
export async function GET(request: NextRequest) {
  const session = await resolveParentSession(request)
  if (!session) return unauthorizedResponse()
  return NextResponse.json({ enabled: await isWalletEnabled() })
}
