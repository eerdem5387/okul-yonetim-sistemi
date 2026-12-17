import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { OKUMA, kisiAdi } from "@/lib/optik-baski/sunucu"

export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, OKUMA)
  if (!auth.ok) return auth.response
  const donem = request.nextUrl.searchParams.get("donem")?.trim()
  const kayitlar = await prisma.optikBaskiKaydi.findMany({
    where: donem ? { donem } : undefined,
    orderBy: { createdAt: "desc" },
    take: 30,
  })
  return NextResponse.json({ kayitlar })
}

/** PDF oluşturulduğunda istemci kaydı yazar */
export async function POST(request: NextRequest) {
  const auth = await requireStaffAccess(request, OKUMA)
  if (!auth.ok) return auth.response
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const ogrenciSayisi = Number(b?.ogrenciSayisi)
  if (!b || !Number.isFinite(ogrenciSayisi)) return NextResponse.json({ error: "Geçersiz kayıt" }, { status: 400 })
  const kayit = await prisma.optikBaskiKaydi.create({
    data: {
      ayarId: typeof b.ayarId === "string" ? b.ayarId : null,
      ayarAdi: typeof b.ayarAdi === "string" ? b.ayarAdi.slice(0, 120) : "Kaydedilmemiş ayar",
      donem: typeof b.donem === "string" ? b.donem.slice(0, 20) : "",
      ogrenciSayisi: Math.max(0, Math.round(ogrenciSayisi)),
      ozet: (b.ozet && typeof b.ozet === "object" ? b.ozet : {}) as Prisma.InputJsonValue,
      basan: kisiAdi(auth.value),
    },
  })
  return NextResponse.json({ kayit })
}
