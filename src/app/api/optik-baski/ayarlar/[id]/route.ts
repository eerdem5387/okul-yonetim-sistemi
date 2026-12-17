import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { YAZMA, ayarTemizle } from "@/lib/optik-baski/sunucu"

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: Ctx) {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const { id } = await params
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const ad = typeof body?.ad === "string" ? body.ad.trim().slice(0, 120) : ""
  if (!ad) return NextResponse.json({ error: "Ayar adı gerekli" }, { status: 400 })
  const ayar = await prisma.optikBaskiAyari
    .update({ where: { id }, data: { ad, ayarlar: ayarTemizle(body?.ayarlar) as unknown as Prisma.InputJsonValue } })
    .catch(() => null)
  if (!ayar) return NextResponse.json({ error: "Ayar bulunamadı" }, { status: 404 })
  return NextResponse.json({ ayar })
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const { id } = await params
  await prisma.optikBaskiAyari.delete({ where: { id } }).catch(() => null)
  return NextResponse.json({ success: true })
}
