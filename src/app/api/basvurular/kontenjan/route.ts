import { requireStaff } from "@/lib/auth/api-guard"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { oturumKalanYerleri } from "@/lib/bursluluk"

export const dynamic = "force-dynamic"

/** Kontenjanı sınırlı oturumların kalan yerleri; `haric` (düzenlenen başvuru) sayılmaz */
export async function GET(request: NextRequest) {
  const auth = await requireStaff(request)
  if (!auth.ok) return auth.response
  const haric = request.nextUrl.searchParams.get("haric") || undefined
  return NextResponse.json({ kalan: await oturumKalanYerleri(prisma, haric) }, { headers: { "Cache-Control": "no-store" } })
}
