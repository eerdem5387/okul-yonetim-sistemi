import { requireStaff, requireStaffAccess } from "@/lib/auth/api-guard"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { basvuruDuzeltmesi } from "@/lib/basvuru-duzenleme"

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authGuard = await requireStaff(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const { id } = await params

    // Başvuruyu sil
    await prisma.basvuru.delete({
      where: { id }
    })

    return NextResponse.json({
      success: true,
      message: "Başvuru başarıyla silindi"
    })
  } catch (error) {
    console.error("Error deleting basvuru:", error)
    
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === 'P2025') {
        return NextResponse.json(
          { error: "Başvuru bulunamadı" },
          { status: 404 }
        )
      }
    }
    
    return NextResponse.json(
      { error: "Başvuru silinirken bir hata oluştu" },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authGuard = await requireStaff(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const { id } = await params
    const body = await request.json()

    const status = body.status as string | undefined
    const note = body.note as string | undefined
    const user = body.user as string | undefined
    const contactedBy = body.contactedBy as string | undefined

    if (status !== 'ILETISIME_GECILDI' && status !== 'ILETISIME_GECILMEDI') {
      return NextResponse.json(
        { error: "Geçersiz iletişim durumu" },
        { status: 400 }
      )
    }

    const updated = await prisma.basvuru.update({
      where: { id },
      data: {
        contactStatus: status,
        contactNote: note ?? null,
        lastContactedAt: new Date(),
        lastContactedBy: contactedBy || user || null,
      }
    })

    return NextResponse.json({
      success: true,
      basvuru: updated,
    })
  } catch (error) {
    console.error("Error updating basvuru contact status:", error)

    if (error && typeof error === 'object' && 'code' in error) {
      const prismaError = error as { code?: string }
      if (prismaError.code === 'P2025') {
        return NextResponse.json(
          { error: "Başvuru bulunamadı" },
          { status: 404 }
        )
      }
    }

    return NextResponse.json(
      { error: "İletişim durumu güncellenirken bir hata oluştu" },
      { status: 500 }
    )
  }
}

/**
 * Başvuru bilgilerini düzeltir (ana menü personeli). Yalnızca gönderilen ve değişen alanlar yazılır;
 * senkronizasyon var olan kayıtlara dokunmadığı için düzeltme korunur.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAccess(request)
  if (!auth.ok) return auth.response
  try {
    const { id } = await params
    const body = await request.json().catch(() => null)
    const mevcut = await prisma.basvuru.findUnique({ where: { id } })
    if (!mevcut) return NextResponse.json({ error: "Başvuru bulunamadı" }, { status: 404 })

    const sonuc = basvuruDuzeltmesi(mevcut, body)
    if (!sonuc.ok) {
      return NextResponse.json({ error: "Lütfen işaretli alanları düzeltin.", alanlar: sonuc.hatalar }, { status: 400 })
    }
    const alanlar = Object.keys(sonuc.degisen)
    if (alanlar.length === 0) return NextResponse.json({ success: true, basvuru: mevcut })

    if (sonuc.degisen.ogrenciTc) {
      const cakisan = await prisma.basvuru.findFirst({
        where: { ogrenciTc: sonuc.degisen.ogrenciTc, donem: mevcut.donem, id: { not: id } },
        select: { ogrenciAdSoyad: true },
      })
      if (cakisan) {
        const mesaj = `Bu TC ile aynı dönemde başka bir başvuru var: ${cakisan.ogrenciAdSoyad}`
        return NextResponse.json({ error: mesaj, alanlar: { ogrenciTc: mesaj } }, { status: 409 })
      }
    }

    const basvuru = await prisma.basvuru.update({
      where: { id },
      data: {
        ...sonuc.degisen,
        duzenlenmeTarihi: new Date(),
        duzenleyen: `${auth.value.firstName} ${auth.value.lastName}`,
      },
    })
    console.info(`[basvuru] Düzeltildi: id=${id} yapan=${auth.value.staffId} alanlar=${alanlar.join(",")}`)
    return NextResponse.json({ success: true, basvuru })
  } catch (error) {
    console.error("Error editing basvuru:", error)
    return NextResponse.json({ error: "Başvuru güncellenirken bir hata oluştu" }, { status: 500 })
  }
}
