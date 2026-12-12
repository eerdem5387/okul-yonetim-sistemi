import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, readJson, walletErrorResponse } from "@/lib/wallet/http"
import { PARENT_LIMIT_MAX_KURUS, parentWalletGuard, parentWalletSummary } from "@/lib/wallet/parent"
import { setDailyLimit } from "@/lib/wallet/service"
import { formatTL } from "@/lib/wallet/money"

type Body = {
  studentId: string
  /** salePointId null = toplam günlük limit; amountKurus null = limiti kaldır */
  limits: { salePointId: string | null; amountKurus: number | null }[]
}

/**
 * PUT /api/parents/wallet/limits
 * Velinin günlük limitleri. Kasalar en geç bir eşitleme turunda (15 sn) yeni limitle çalışır;
 * kart okutulduğunda sunucudan okunan değer zaten günceldir.
 */
export async function PUT(request: NextRequest) {
  const body = await readJson<Body>(request)
  const guard = await parentWalletGuard(request, typeof body.studentId === "string" ? body.studentId : null)
  if (!guard.ok) return guard.response
  const limits = Array.isArray(body.limits) ? body.limits : []
  if (!limits.length || limits.length > 10) return jsonError("Limit listesi geçersiz.", 400)

  const salePointIds = new Set(
    (await prisma.salePoint.findMany({ where: { isActive: true }, select: { id: true } })).map((s) => s.id)
  )
  for (const l of limits) {
    if (l.salePointId !== null && (typeof l.salePointId !== "string" || !salePointIds.has(l.salePointId))) {
      return jsonError("Satış alanı bulunamadı.", 400)
    }
    if (l.amountKurus !== null && (!Number.isSafeInteger(l.amountKurus) || l.amountKurus < 0)) {
      return jsonError("Limit geçersiz.", 400)
    }
    if (l.amountKurus !== null && l.amountKurus > PARENT_LIMIT_MAX_KURUS) {
      return jsonError(`Günlük limit en fazla ${formatTL(PARENT_LIMIT_MAX_KURUS)} olabilir.`, 400)
    }
  }
  try {
    for (const l of limits) {
      await setDailyLimit({ studentId: guard.studentId, salePointId: l.salePointId, amountKurus: l.amountKurus, actor: guard.actor })
    }
    return NextResponse.json(await parentWalletSummary(guard.parentId, guard.studentId))
  } catch (error) {
    return walletErrorResponse(error, "parent limits")
  }
}
