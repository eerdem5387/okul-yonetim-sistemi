import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { YAZMA, otomatikAta, kuralYaniti } from "@/lib/derslik/bursluluk"

/** { oturum, mod: "tamamla" | "bastan" } */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const b = await request.json().catch(() => ({}))
  return kuralYaniti(() => otomatikAta(b?.oturum, b?.mod))
}
