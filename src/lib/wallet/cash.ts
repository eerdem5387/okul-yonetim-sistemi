import { prisma } from "@/lib/prisma"
import { istanbulDay } from "./day"
import { WalletError } from "./errors"
import { fromKurus, toKurus } from "./money"

/** Gün sonu nakit kapanışı: personelin o gün aldığı (iptal edilmemiş) nakit yüklemelerin toplamı */

export function dayFromKey(key: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new WalletError("INVALID_STATUS", "Tarih geçersiz.")
  return istanbulDay(new Date(`${key}T12:00:00+03:00`))
}

export async function cashSummary(dayKey: string, staffId?: string) {
  const day = dayFromKey(dayKey)
  const rows = await prisma.topUp.groupBy({
    by: ["staffId"],
    where: {
      channel: "CASH",
      status: "COMPLETED",
      createdAt: { gte: day.start, lt: day.end },
      ...(staffId ? { staffId } : {}),
    },
    _sum: { amount: true },
    _count: { _all: true },
  })
  return rows
    .filter((r) => r.staffId)
    .map((r) => ({ staffId: r.staffId!, expectedKurus: r._sum.amount ? toKurus(r._sum.amount) : 0, count: r._count._all }))
}

export async function isCashSessionClosed(staffId: string, dayKey: string): Promise<boolean> {
  const row = await prisma.cashSession.findUnique({
    where: { staffId_date: { staffId, date: dayKey } },
    select: { closedAt: true },
  })
  return !!row?.closedAt
}

export async function closeCashSession(input: { staffId: string; dayKey: string; countedKurus: number; note: string | null }) {
  if (!Number.isSafeInteger(input.countedKurus) || input.countedKurus < 0) {
    throw new WalletError("INVALID_AMOUNT", "Sayılan tutar geçersiz.")
  }
  if (await isCashSessionClosed(input.staffId, input.dayKey)) {
    throw new WalletError("CASH_SESSION_CLOSED", "Bu günün kapanışı zaten yapılmış.")
  }
  const [summary] = await cashSummary(input.dayKey, input.staffId)
  const expected = summary?.expectedKurus ?? 0
  const difference = input.countedKurus - expected
  if (difference !== 0 && !input.note) {
    throw new WalletError("NOTE_REQUIRED", "Kasa farkı var; açıklama yazın.")
  }
  const data = {
    closedAt: new Date(),
    expectedCash: fromKurus(expected),
    countedCash: fromKurus(input.countedKurus),
    difference: fromKurus(difference),
    note: input.note,
  }
  return prisma.cashSession.upsert({
    where: { staffId_date: { staffId: input.staffId, date: input.dayKey } },
    create: { staffId: input.staffId, date: input.dayKey, ...data },
    update: data,
  })
}
