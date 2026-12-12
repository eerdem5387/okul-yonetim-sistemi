import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { blockCard } from "@/lib/wallet/cards"
import { jsonError, readJson, walletErrorResponse } from "@/lib/wallet/http"
import { parentWalletGuard, parentWalletSummary } from "@/lib/wallet/parent"

/**
 * POST /api/parents/wallet/cards/block { studentId, cardId }
 * Veli kartı kayıp bildirir: kart hemen kapanır, kasalar bir sonraki eşitlemede (15 sn) de reddeder.
 * Kartı yeniden açmak ya da yeni kart vermek öğrenci işlerindedir.
 */
export async function POST(request: NextRequest) {
  const body = await readJson<{ studentId: string; cardId: string }>(request)
  const guard = await parentWalletGuard(request, typeof body.studentId === "string" ? body.studentId : null)
  if (!guard.ok) return guard.response
  const cardId = typeof body.cardId === "string" ? body.cardId : ""
  const card = await prisma.card.findUnique({ where: { id: cardId }, select: { studentId: true } })
  if (!card || card.studentId !== guard.studentId) return jsonError("Kart bulunamadı.", 404)
  try {
    await blockCard({
      cardId,
      status: "LOST",
      reason: "Veli uygulamadan kayıp bildirdi",
      // Kapatanın personel olarak görünmemesi için kimlik yazılmaz; neden metni veliyi belirtir
      actor: { id: null, type: "parent", name: "Veli" },
    })
    return NextResponse.json(await parentWalletSummary(guard.parentId, guard.studentId))
  } catch (error) {
    return walletErrorResponse(error, "parent block card")
  }
}
