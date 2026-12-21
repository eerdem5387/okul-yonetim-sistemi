import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { derslikAnahtari, derslikDogrula, type DerslikVerisi } from "@/lib/derslik/dogrula"
import { BLOK_SIRASI, DERSLIK_SIRASI } from "@/lib/derslik/sorgu"
import { prisma } from "@/lib/prisma"

export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "view" })
  if (!auth.ok) return auth.response
  const [derslikler, bloklar] = await Promise.all([
    prisma.derslik.findMany({ orderBy: DERSLIK_SIRASI }),
    prisma.derslikBlok.findMany({ orderBy: BLOK_SIRASI }),
  ])
  return NextResponse.json({ derslikler, bloklar })
}

/** Bir ya da birden çok derslik ekler: { derslikler: [...] } */
export async function POST(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "create" })
  if (!auth.ok) return auth.response
  const body = await request.json().catch(() => null)
  const liste: unknown[] = Array.isArray(body?.derslikler) ? body.derslikler : []
  if (!liste.length || liste.length > 100) return NextResponse.json({ error: "Eklenecek derslik yok" }, { status: 400 })

  const [mevcut, bloklar] = await Promise.all([
    prisma.derslik.findMany({ select: { ad: true, blokId: true, siraNo: true } }),
    prisma.derslikBlok.findMany({ select: { id: true } }),
  ])
  const adlar = new Set(mevcut.map(derslikAnahtari))
  let siraNo = mevcut.reduce((m, d) => Math.max(m, d.siraNo), 0)
  const veri: DerslikVerisi[] = []
  for (const x of liste) {
    const s = derslikDogrula(x)
    if (!s.ok) return NextResponse.json({ error: s.hata }, { status: 400 })
    if (s.veri.blokId && !bloklar.some((b) => b.id === s.veri.blokId)) return NextResponse.json({ error: "Blok bulunamadı" }, { status: 400 })
    const anahtar = derslikAnahtari(s.veri)
    if (adlar.has(anahtar)) return NextResponse.json({ error: `"${s.veri.ad}" adında bir derslik bu blokta zaten var` }, { status: 409 })
    adlar.add(anahtar)
    veri.push({ ...s.veri, siraNo: s.veri.siraNo || ++siraNo })
  }
  const sonuc = await prisma.derslik.createMany({ data: veri, skipDuplicates: true })
  return NextResponse.json({ eklenen: sonuc.count })
}
