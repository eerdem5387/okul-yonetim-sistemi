import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { YAZMA, profilTemizle } from "@/lib/optik-baski/sunucu"

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: Ctx) {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const { id } = await params
  const veri = profilTemizle(await request.json().catch(() => null))
  if (!veri) return NextResponse.json({ error: "Profil adı gerekli" }, { status: 400 })
  const profil = await prisma.optikYaziciProfili.update({ where: { id }, data: veri }).catch(() => null)
  if (!profil) return NextResponse.json({ error: "Profil bulunamadı" }, { status: 404 })
  return NextResponse.json({ profil })
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const { id } = await params
  await prisma.optikYaziciProfili.delete({ where: { id } }).catch(() => null)
  return NextResponse.json({ success: true })
}
