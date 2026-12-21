import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { OKUMA, YAZMA, burslulukDerslikVerisi, kuralYaniti, salonlariKaydet } from "@/lib/derslik/bursluluk"

/** Bir oturumun derslikleri, yerleşen/bekleyen öğrencileri ve gözetmenleri */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireStaffAccess(request, OKUMA)
  if (!auth.ok) return auth.response
  return kuralYaniti(() => burslulukDerslikVerisi(request.nextUrl.searchParams.get("oturum") ?? ""))
}

/** Oturumda kullanılacak derslikler: { oturum, salonlar: [{ derslikId, kontenjan }], onay? } */
export async function PUT(request: NextRequest): Promise<NextResponse> {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const b = await request.json().catch(() => ({}))
  return kuralYaniti(() => salonlariKaydet(b?.oturum, b?.salonlar, b?.onay === true))
}
