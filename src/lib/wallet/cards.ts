import { prisma } from "@/lib/prisma"
import { WalletError } from "./errors"
import { normalizeCardUid } from "./rules"
import { getOrCreateWallet, type WalletActor } from "./service"

/**
 * Kartı öğrenciye tanımlar. Aynı fiziksel kart başka bir öğrencide aktifse reddedilir;
 * kayıp/iptal edilmiş bir kart yeniden tanımlanabilir (satır yeni öğrenciye geçer, satış geçmişi
 * Sale.walletId üzerinden eski öğrencide kalır).
 */
export async function assignCard(input: { studentId: string; rawUid: string; actor: WalletActor }) {
  const uid = normalizeCardUid(input.rawUid)
  const student = await prisma.student.findUnique({ where: { id: input.studentId }, select: { id: true, leftAt: true } })
  if (!student) throw new WalletError("STUDENT_NOT_FOUND", "Öğrenci bulunamadı.")
  if (student.leftAt) throw new WalletError("INVALID_STATUS", "Okuldan ayrılmış öğrenciye kart tanımlanamaz.")
  await getOrCreateWallet(input.studentId)

  const existing = await prisma.card.findUnique({
    where: { uid },
    include: { student: { select: { firstName: true, lastName: true } } },
  })
  const data = {
    studentId: input.studentId,
    status: "ACTIVE" as const,
    assignedAt: new Date(),
    assignedById: input.actor.id,
    blockedAt: null,
    blockedById: null,
    blockReason: null,
  }
  if (existing) {
    if (existing.status === "ACTIVE") {
      if (existing.studentId === input.studentId) return existing
      throw new WalletError(
        "INVALID_CARD_UID",
        `Bu kart ${existing.student.firstName} ${existing.student.lastName} adına tanımlı. Önce o öğrencide kartı iptal edin.`
      )
    }
    return prisma.card.update({ where: { id: existing.id }, data })
  }
  return prisma.card.create({ data: { uid, ...data } })
}

export async function blockCard(input: {
  cardId: string
  status: "LOST" | "CANCELLED"
  reason: string | null
  actor: WalletActor
}) {
  const card = await prisma.card.findUnique({ where: { id: input.cardId } })
  if (!card) throw new WalletError("CARD_NOT_FOUND", "Kart bulunamadı.")
  if (card.status !== "ACTIVE") throw new WalletError("INVALID_STATUS", "Kart zaten kapatılmış.")
  return prisma.card.update({
    where: { id: card.id },
    data: { status: input.status, blockedAt: new Date(), blockedById: input.actor.id, blockReason: input.reason },
  })
}
