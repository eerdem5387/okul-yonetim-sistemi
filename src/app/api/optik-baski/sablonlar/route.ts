import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { OKUMA, hazirSablonlariEsitle, sablonDto } from "@/lib/optik-baski/sunucu"

/** Optik form şablonları (hazır şablonlar ilk istekte eşitlenir) */
export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, OKUMA)
  if (!auth.ok) return auth.response
  try {
    await hazirSablonlariEsitle(prisma)
    const satirlar = await prisma.optikFormSablonu.findMany({ orderBy: [{ sistem: "desc" }, { ad: "asc" }] })
    return NextResponse.json({ sablonlar: satirlar.map(sablonDto) })
  } catch (error) {
    console.error("[optik-baski] şablonlar:", error)
    return NextResponse.json({ error: "Şablonlar yüklenemedi" }, { status: 500 })
  }
}
