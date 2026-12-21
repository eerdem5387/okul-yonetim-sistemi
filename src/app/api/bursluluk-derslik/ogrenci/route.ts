import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { YAZMA, ogrenciGuncelle, kuralYaniti } from "@/lib/derslik/bursluluk"

/** { basvuruId, salonId } ya da { basvuruId, sabit } */
export async function PUT(request: NextRequest): Promise<NextResponse> {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const b = await request.json().catch(() => ({}))
  return kuralYaniti(() => ogrenciGuncelle(b ?? {}))
}
