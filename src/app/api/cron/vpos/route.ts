import { NextResponse, type NextRequest } from "next/server"
import { timingSafeEqual } from "crypto"
import { reconcilePending } from "@/lib/wallet/vpos/service"

export const dynamic = "force-dynamic"
export const maxDuration = 300

function isCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  const header = request.headers.get("authorization") ?? ""
  if (!secret || !header.startsWith("Bearer ")) return false
  const a = Buffer.from(header.slice(7))
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Zamanlanmış görev: dönüşü gelmemiş kartla yüklemeleri bankaya sorar */
export async function GET(request: NextRequest) {
  if (!isCron(request)) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 })
  return NextResponse.json(await reconcilePending())
}
