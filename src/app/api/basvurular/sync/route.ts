import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { requireStaff } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { payloadDonem } from "@/lib/bursluluk"

/**
 * Başvuru sistemindeki başvurulardan burada olmayanları ekler.
 *
 * Hiçbir başvuruyu SİLMEZ ve var olanları değiştirmez: okul yönetimindeki kayıtlar, başvuru
 * sistemi boşalsa bile korunmalıdır (2026-12-04'te kaynak veritabanı boşaldıktan sonra bu uç
 * kaynakta olmayan ~1000 başvuruyu silmişti).
 */
export async function POST(request: NextRequest) {
  const authGuard = await requireStaff(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const webhookSecret = process.env.WEBHOOK_SECRET
    const basvuruSistemiUrl = process.env.BASVURU_SISTEMI_URL || 'https://basvuru-sistemi.vercel.app'

    if (!webhookSecret) {
      return NextResponse.json(
        { error: "WEBHOOK_SECRET tanımlı değil" },
        { status: 500 }
      )
    }

    // Başvuru sisteminden tüm başvuruları çek
    const response = await fetch(`${basvuruSistemiUrl}/api/sync/basvurular`, {
      headers: {
        'Authorization': `Bearer ${webhookSecret}`
      }
    })

    if (!response.ok) {
      throw new Error(`Sync API error: ${response.status}`)
    }

    const data = await response.json()
    const basvurular = data.basvurular || []


    let synced = 0
    let skipped = 0
    let errors = 0

    // Her başvuruyu işle (yalnızca yeni olanları ekle)
    for (const payload of basvurular) {
      try {
        // Aynı externalId ile daha önce kayıt var mı kontrol et
        const existingBasvuru = await prisma.basvuru.findUnique({
          where: { externalId: payload.id }
        })

        if (existingBasvuru) {
          skipped++
          continue
        }

        // Veritabanına kaydet
        await prisma.basvuru.create({
          data: {
            externalId: payload.id,
            ogrenciAdSoyad: payload.ogrenciAdSoyad,
            ogrenciTc: payload.ogrenciTc,
            donem: payloadDonem(payload.donem),
            okul: payload.okul,
            ogrenciSinifi: payload.ogrenciSinifi,
            ogrenciSube: payload.ogrenciSube || "Belirtilmedi",
            sinavGunu: payload.sinavGunu || "Belirtilmedi",
            oturum: typeof payload.oturum === "string" ? payload.oturum.slice(0, 100) : "",
            babaAdSoyad: payload.babaAdSoyad,
            babaMeslek: payload.babaMeslek,
            babaIsAdresi: payload.babaIsAdresi || "",
            babaCepTel: payload.babaCepTel,
            anneAdSoyad: payload.anneAdSoyad,
            anneMeslek: payload.anneMeslek,
            anneIsAdresi: payload.anneIsAdresi || "",
            anneCepTel: payload.anneCepTel,
            adresIl: payload.adresIl || "",
            adresIlce: payload.adresIlce || "",
            adresMahalle: payload.adresMahalle || "",
            adresDetay: payload.adresDetay || "",
            email: payload.email || "",
            createdAt: new Date(payload.createdAt),
            syncedAt: new Date(),
          }
        })

        synced++
      } catch (error) {
        console.error(`[Sync] Başvuru kaydedilemedi: ${payload.id}`, error)
        errors++
      }
    }

    return NextResponse.json({
      success: true,
      message: "Senkronizasyon tamamlandı",
      stats: {
        total: basvurular.length,
        synced,
        skipped,
        errors
      }
    })
  } catch (error) {
    console.error("[Sync] Hata:", error)
    return NextResponse.json(
      { 
        error: "Senkronizasyon başarısız",
        message: error instanceof Error ? error.message : "Unknown error"
      },
      { status: 500 }
    )
  }
}

