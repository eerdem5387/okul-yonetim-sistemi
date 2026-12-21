import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { KuralHatasi, OKUMA, burslulukDerslikVerisi, kuralYaniti } from "@/lib/derslik/bursluluk"
import { derslikListesiPdf, type ListeTuru } from "@/lib/derslik/pdf"

const TURLER: ListeTuru[] = ["kapi", "yoklama", "genel"]

/** Derslik listesi PDF'i (mobil uygulama; web aynı PDF'i tarayıcıda üretir): ?oturum&tur&salon? */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireStaffAccess(request, OKUMA)
  if (!auth.ok) return auth.response
  const q = request.nextUrl.searchParams
  let pdf: Uint8Array | null = null
  const hata = await kuralYaniti(async () => {
    const tur = TURLER.find((t) => t === q.get("tur"))
    if (!tur) throw new KuralHatasi("Liste türü bulunamadı")
    const veri = await burslulukDerslikVerisi(q.get("oturum") ?? "")
    const salonlar = q.get("salon") ? veri.salonlar.filter((s) => s.id === q.get("salon")) : veri.salonlar
    if (!salonlar.some((s) => s.ogrenciler.length)) throw new KuralHatasi("Bu listede öğrenci yok")
    const font = await fetch(new URL("/fonts/Inter-Medium.ttf", request.nextUrl.origin))
    if (!font.ok) throw new Error(`Yazı tipi alınamadı: ${font.status}`)
    pdf = await derslikListesiPdf({
      tur,
      salonlar,
      oturum: veri.oturumlar.find((o) => o.key === veri.oturum)?.etiket ?? "",
      fontBytes: await font.arrayBuffer(),
    })
  })
  if (!pdf) return hata
  return new NextResponse(pdf as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="bursluluk-${q.get("tur")}-${q.get("oturum")}.pdf"`,
      "Cache-Control": "no-store",
    },
  })
}
