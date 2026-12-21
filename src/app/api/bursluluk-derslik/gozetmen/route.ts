import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { YAZMA, gozetmenAdaylari, gozetmenleriKaydet, kuralYaniti } from "@/lib/derslik/bursluluk"

/** { salonId, staffIds } */
export async function PUT(request: NextRequest): Promise<NextResponse> {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const b = await request.json().catch(() => ({}))
  return kuralYaniti(() => gozetmenleriKaydet(b ?? {}))
}

/** Görevlendirilebilecek öğretmenler ve o günkü izin durumları */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  return kuralYaniti(async () => ({ adaylar: await gozetmenAdaylari(request.nextUrl.searchParams.get("oturum")) }))
}
