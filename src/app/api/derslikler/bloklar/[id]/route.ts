import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { adAnahtari, blokAdi } from "@/lib/derslik/dogrula"
import { prisma } from "@/lib/prisma"

type Ctx = { params: Promise<{ id: string }> }

/** Blok adını değiştirir: { ad } */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "edit" })
  if (!auth.ok) return auth.response
  const { id } = await params
  const ad = blokAdi((await request.json().catch(() => null))?.ad)
  if (!ad) return NextResponse.json({ error: "Blok adı gerekli" }, { status: 400 })
  const digerleri = await prisma.derslikBlok.findMany({ where: { id: { not: id } }, select: { ad: true } })
  if (digerleri.some((b) => adAnahtari(b.ad) === adAnahtari(ad))) {
    return NextResponse.json({ error: `"${ad}" adında bir blok zaten var` }, { status: 409 })
  }
  const { count } = await prisma.derslikBlok.updateMany({ where: { id }, data: { ad } })
  if (!count) return NextResponse.json({ error: "Blok bulunamadı" }, { status: 404 })
  return NextResponse.json({ success: true })
}

/** Yalnızca boş blok silinir */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "delete" })
  if (!auth.ok) return auth.response
  const { id } = await params
  const adet = await prisma.derslik.count({ where: { blokId: id } })
  if (adet) return NextResponse.json({ error: `Bu blokta ${adet} derslik var. Önce derslikleri başka bloğa taşıyın ya da silin.` }, { status: 409 })
  await prisma.derslikBlok.deleteMany({ where: { id } })
  return NextResponse.json({ success: true })
}
