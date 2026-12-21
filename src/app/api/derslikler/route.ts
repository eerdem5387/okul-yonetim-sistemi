import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { derslikAnahtari, derslikDogrula, type DerslikVerisi } from "@/lib/derslik/dogrula"
import { prisma } from "@/lib/prisma"

export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "view" })
  if (!auth.ok) return auth.response
  const derslikler = await prisma.derslik.findMany({ orderBy: [{ siraNo: "asc" }, { ad: "asc" }] })
  return NextResponse.json({ derslikler })
}

/** Bir ya da birden çok derslik ekler: { derslikler: [...] } */
export async function POST(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "derslikler", action: "create" })
  if (!auth.ok) return auth.response
  const body = await request.json().catch(() => null)
  const liste: unknown[] = Array.isArray(body?.derslikler) ? body.derslikler : []
  if (!liste.length || liste.length > 100) return NextResponse.json({ error: "Eklenecek derslik yok" }, { status: 400 })

  const mevcut = await prisma.derslik.findMany({ select: { ad: true, siraNo: true } })
  const adlar = new Set(mevcut.map((d) => derslikAnahtari(d.ad)))
  let siraNo = mevcut.reduce((m, d) => Math.max(m, d.siraNo), 0)
  const veri: DerslikVerisi[] = []
  for (const x of liste) {
    const s = derslikDogrula(x)
    if (!s.ok) return NextResponse.json({ error: s.hata }, { status: 400 })
    const anahtar = derslikAnahtari(s.veri.ad)
    if (adlar.has(anahtar)) return NextResponse.json({ error: `"${s.veri.ad}" adında bir derslik zaten var` }, { status: 409 })
    adlar.add(anahtar)
    veri.push({ ...s.veri, siraNo: s.veri.siraNo || ++siraNo })
  }
  const sonuc = await prisma.derslik.createMany({ data: veri, skipDuplicates: true })
  return NextResponse.json({ eklenen: sonuc.count })
}
