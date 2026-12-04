import { requireStaff } from "@/lib/auth/api-guard"
import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

// Debug endpoint - Veritabanında başvuru var mı kontrol etmek için
export async function GET(request: NextRequest) {
  const authGuard = await requireStaff(request)
  if (!authGuard.ok) return authGuard.response
  try {
    const count = await prisma.basvuru.count()
    const basvurular = await prisma.basvuru.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' }
    })

    // Test başvurularını işaretle
    const basvurularWithTestFlag = basvurular.map(b => ({
      ...b,
      isTest: b.ogrenciAdSoyad.includes('TEST') || 
              b.okul === 'Test Okulu' ||
              b.externalId.startsWith('test-')
    }))

    return NextResponse.json({
      count,
      basvurular: basvurularWithTestFlag,
      message: count > 0 ? `${count} başvuru bulundu` : 'Veritabanında başvuru yok'
    })
  } catch (error) {
    console.error("Debug error:", error)
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Unknown error',
      count: 0,
      basvurular: []
    }, { status: 500 })
  }
}
