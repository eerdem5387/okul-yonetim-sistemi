import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { adAnahtari, blokAdi } from "@/lib/derslik/dogrula"
import { prisma } from "@/lib/prisma"

/** Blok ekler: { ad } */
export async function POST(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "create" })
  if (!auth.ok) return auth.response
  const ad = blokAdi((await request.json().catch(() => null))?.ad)
  if (!ad) return NextResponse.json({ error: "Blok adı gerekli" }, { status: 400 })
  const mevcut = await prisma.derslikBlok.findMany({ select: { ad: true, siraNo: true } })
  if (mevcut.some((b) => adAnahtari(b.ad) === adAnahtari(ad))) {
    return NextResponse.json({ error: `"${ad}" adında bir blok zaten var` }, { status: 409 })
  }
  const blok = await prisma.derslikBlok.create({ data: { ad, siraNo: Math.max(0, ...mevcut.map((b) => b.siraNo)) + 1 } })
  return NextResponse.json({ blok })
}
