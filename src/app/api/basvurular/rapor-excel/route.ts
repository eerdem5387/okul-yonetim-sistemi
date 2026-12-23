import { NextRequest, NextResponse } from "next/server"
import { raporExceliOlustur, type ExcelBasvuru } from "@/app/basvurular/raporExcel"
import { requireStaff } from "@/lib/auth/api-guard"

export const maxDuration = 60

const GUN = /^\d{4}-\d{2}-\d{2}$/
const gun = (v: unknown): v is string => typeof v === "string" && GUN.test(v) && !Number.isNaN(Date.parse(v))
const metin = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "")
/** Günlük sayfası aralıktaki her gün için bir satır yazar */
const EN_FAZLA_GUN = 1100

/** Mobil uygulama için detaylı rapor Excel'i: ekranda süzülmüş başvurular gönderilir, web'in indirdiği dosyanın aynısı döner. */
export async function POST(request: NextRequest) {
  const auth = await requireStaff(request)
  if (!auth.ok) return auth.response
  try {
    const body = await request.json().catch(() => null)
    const { baslangic, bitis } = body ?? {}
    if (!gun(baslangic) || !gun(bitis) || bitis < baslangic || Date.parse(bitis) - Date.parse(baslangic) > EN_FAZLA_GUN * 86_400_000) {
      return NextResponse.json({ error: "Geçerli bir tarih aralığı seçin" }, { status: 400 })
    }
    const satirlar: unknown[] = Array.isArray(body.basvurular) ? body.basvurular : []
    const basvurular: ExcelBasvuru[] = satirlar.flatMap((v) => {
      const o = (v ?? {}) as Record<string, unknown>
      const createdAt = metin(o.createdAt, 40)
      return Number.isNaN(Date.parse(createdAt)) ? [] : [{ okul: metin(o.okul, 300), ogrenciSinifi: metin(o.ogrenciSinifi, 40), createdAt }]
    })
    const siniflar = (Array.isArray(body.siniflar) ? body.siniflar : []).map((s: unknown) => metin(s, 40)).filter(Boolean).slice(0, 12)
    if (!basvurular.length || !siniflar.length) return NextResponse.json({ error: "Bu seçime uyan başvuru yok" }, { status: 400 })

    const { blob, dosyaAdi } = await raporExceliOlustur({
      basvurular,
      siniflar,
      donemEtiket: metin(body.donemEtiket, 40),
      baslangic,
      bitis,
      filtreAciklama: metin(body.filtreAciklama, 300),
    })
    return new NextResponse(blob, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${dosyaAdi}"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("[basvurular/rapor-excel POST]", error)
    return NextResponse.json({ error: "Excel dosyası oluşturulamadı" }, { status: 500 })
  }
}
