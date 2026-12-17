import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { OKUMA, YAZMA, profilTemizle } from "@/lib/optik-baski/sunucu"

export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, OKUMA)
  if (!auth.ok) return auth.response
  const profiller = await prisma.optikYaziciProfili.findMany({ orderBy: { ad: "asc" } })
  return NextResponse.json({ profiller })
}

export async function POST(request: NextRequest) {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const veri = profilTemizle(await request.json().catch(() => null))
  if (!veri) return NextResponse.json({ error: "Profil adı gerekli" }, { status: 400 })
  const profil = await prisma.optikYaziciProfili.create({ data: veri })
  return NextResponse.json({ profil })
}
