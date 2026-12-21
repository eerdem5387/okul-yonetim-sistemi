import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { derslikAnahtari, derslikDogrula } from "@/lib/derslik/dogrula"
import { prisma } from "@/lib/prisma"

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: Ctx) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "edit" })
  if (!auth.ok) return auth.response
  const { id } = await params
  const s = derslikDogrula(await request.json().catch(() => null))
  if (!s.ok) return NextResponse.json({ error: s.hata }, { status: 400 })
  if (s.veri.blokId && !(await prisma.derslikBlok.count({ where: { id: s.veri.blokId } }))) {
    return NextResponse.json({ error: "Blok bulunamadı" }, { status: 400 })
  }
  const digerleri = await prisma.derslik.findMany({ where: { id: { not: id }, blokId: s.veri.blokId }, select: { ad: true, blokId: true } })
  if (digerleri.some((d) => derslikAnahtari(d) === derslikAnahtari(s.veri))) {
    return NextResponse.json({ error: `"${s.veri.ad}" adında bir derslik bu blokta zaten var` }, { status: 409 })
  }
  const { count } = await prisma.derslik.updateMany({ where: { id }, data: s.veri })
  if (!count) return NextResponse.json({ error: "Derslik bulunamadı" }, { status: 404 })
  return NextResponse.json({ success: true })
}

/** Hiç kullanılmamış derslik silinir; sınavda kullanılan derslik pasife alınmalıdır. */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "delete" })
  if (!auth.ok) return auth.response
  const { id } = await params
  if (await prisma.burslulukSinavSalonu.count({ where: { derslikId: id } })) {
    return NextResponse.json({ error: "Bu derslik bir sınavda kullanılıyor. Silmek yerine pasife alın." }, { status: 409 })
  }
  await prisma.derslik.deleteMany({ where: { id } })
  return NextResponse.json({ success: true })
}
