import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { AKTIF_BURSLULUK_DONEM, AKTIF_OTURUMLAR } from "@/lib/bursluluk"
import { OKUMA, burslulukDerslikVerisi } from "@/lib/derslik/bursluluk"
import type { DerslikYeri } from "@/lib/optik-baski/tipler"

export type OptikDerslikSalonu = { id: string; ad: string; oturum: string; kontenjan: number; gozetmenler: string[] }

/** Optik baskı için tüm oturumların derslik yerleşimi: hangi öğrenci hangi derslikte, kaçıncı sırada */
export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, OKUMA)
  if (!auth.ok) return auth.response
  const veriler = await Promise.all(AKTIF_OTURUMLAR.map((o) => burslulukDerslikVerisi(o.key)))
  const salonlar: OptikDerslikSalonu[] = []
  const yerler: Record<string, DerslikYeri> = {}
  veriler.forEach((v, i) => {
    for (const s of v.salonlar) {
      salonlar.push({ id: s.id, ad: s.ad, oturum: AKTIF_OTURUMLAR[i]!.key, kontenjan: s.kontenjan, gozetmenler: s.gozetmenler.map((g) => g.ad) })
      for (const o of s.ogrenciler) yerler[o.basvuruId] = { salonId: s.id, salonAd: s.ad, salonSirasi: salonlar.length, sira: o.sira }
    }
  })
  return NextResponse.json({ donem: AKTIF_BURSLULUK_DONEM, salonlar, yerler })
}
