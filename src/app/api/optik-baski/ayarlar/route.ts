import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { OKUMA, YAZMA, ayarTemizle, kisiAdi } from "@/lib/optik-baski/sunucu"

/** Sınav baskı ayarları (dönem bazında) */
export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, OKUMA)
  if (!auth.ok) return auth.response
  const donem = request.nextUrl.searchParams.get("donem")?.trim()
  const ayarlar = await prisma.optikBaskiAyari.findMany({
    where: donem ? { donem } : undefined,
    orderBy: { updatedAt: "desc" },
  })
  return NextResponse.json({ ayarlar })
}

export async function POST(request: NextRequest) {
  const auth = await requireStaffAccess(request, YAZMA)
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const ad = typeof body?.ad === "string" ? body.ad.trim().slice(0, 120) : ""
  const donem = typeof body?.donem === "string" ? body.donem.trim().slice(0, 20) : ""
  if (!ad || !donem) return NextResponse.json({ error: "Ayar adı ve dönem gerekli" }, { status: 400 })
  const ayar = await prisma.optikBaskiAyari.create({
    data: { ad, donem, ayarlar: ayarTemizle(body?.ayarlar) as unknown as Prisma.InputJsonValue, olusturan: kisiAdi(auth.value) },
  })
  return NextResponse.json({ ayar })
}
