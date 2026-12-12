/**
 * Veli tarafı: velinin kendi çocuğunun cüzdanını görmesi, günlük limitleri, kayıp kart ve bildirim tercihleri.
 * Veli yalnızca hesabına bağlı öğrencileri görür (bkz. resolveParentSession).
 */
import type { NextRequest } from "next/server"
import type { WalletEntryType } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { resolveParentSession } from "@/lib/auth/api-guard"
import { istanbulDay } from "./day"
import { jsonError } from "./http"
import { fromKurus, toKurus } from "./money"
import { remainingFor, sumSpent } from "./rules"
import { isWalletEnabled } from "./settings"
import { DEFAULT_PARENT_PREFS, type ParentPrefs } from "./notify-rules"
import type { WalletActor } from "./service"

/** Bir günlük limit en fazla bu kadar olabilir (yanlış yazıma karşı): 10.000 ₺ */
export const PARENT_LIMIT_MAX_KURUS = 1_000_000
/** Düşük bakiye uyarı eşiği en fazla: 5.000 ₺ */
export const LOW_BALANCE_MAX_KURUS = 500_000
export const HISTORY_MAX_DAYS = 92

export type ParentGuard =
  | { ok: true; parentId: string; studentId: string; actor: WalletActor }
  | { ok: false; response: Response }

/**
 * Veli oturumu + öğrenci velinin olmalı + modül açık olmalı.
 * Modül kapalıyken veli tarafı tamamen kapalıdır (WALLET_DISABLED): uygulama sekmeyi gizler.
 */
export async function parentWalletGuard(request: NextRequest, studentId: string | null | undefined): Promise<ParentGuard> {
  const session = await resolveParentSession(request)
  if (!session) return { ok: false, response: jsonError("Oturum bulunamadı veya süresi doldu. Lütfen tekrar giriş yapın.", 401) }
  if (!(await isWalletEnabled())) {
    return { ok: false, response: jsonError("Kartlı ödeme henüz kullanıma açılmadı.", 403, { code: "WALLET_DISABLED" }) }
  }
  if (!studentId || !session.studentIds.has(studentId)) {
    return { ok: false, response: jsonError("Bu öğrencinin bilgilerine erişiminiz yok.", 403) }
  }
  return {
    ok: true,
    parentId: session.parentId,
    studentId,
    actor: { id: session.parentId, type: "parent", name: "Veli" },
  }
}

/** Kart numarasının yalnızca son 4 hanesi gösterilir */
export function maskUid(uid: string): string {
  return uid.length <= 4 ? uid : `•••• ${uid.slice(-4)}`
}


/** Cüzdan ekranının üst kısmı: bakiye, bugünkü harcama, limitler, kartlar, bildirim tercihleri */
export async function parentWalletSummary(parentId: string, studentId: string, now = new Date()) {
  const [student, wallet, cards, salePoints] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { id: true, firstName: true, lastName: true } }),
    prisma.wallet.findUnique({ where: { studentId } }),
    prisma.card.findMany({ where: { studentId }, orderBy: { assignedAt: "desc" } }),
    prisma.salePoint.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ])
  const day = istanbulDay(now)
  const [limits, todaySales, pref] = wallet
    ? await Promise.all([
        prisma.spendingLimit.findMany({ where: { walletId: wallet.id } }),
        prisma.sale.findMany({
          where: { walletId: wallet.id, status: "COMPLETED", soldAt: { gte: day.start, lt: day.end } },
          select: { salePointId: true, total: true },
        }),
        prisma.walletParentPref.findUnique({ where: { parentId_walletId: { parentId, walletId: wallet.id } } }),
      ])
    : [[], [], null]

  const balanceKurus = wallet ? toKurus(wallet.balance) : 0
  const dailyLimits = limits.map((l) => ({ salePointId: l.salePointId, dailyKurus: toKurus(l.dailyAmount) }))
  const spent = sumSpent(todaySales.map((s) => ({ salePointId: s.salePointId, totalKurus: toKurus(s.total) })))
  const totalLimit = dailyLimits.find((l) => l.salePointId === null)

  return {
    student: student ? { id: student.id, name: `${student.firstName} ${student.lastName}` } : null,
    hasWallet: !!wallet,
    walletStatus: wallet?.status ?? "ACTIVE",
    /** Havale/EFT açıklamasına yazılacak kod */
    paymentCode: wallet?.paymentCode ?? null,
    balanceKurus,
    today: {
      dayKey: day.key,
      spentKurus: spent.totalKurus,
      totalLimitKurus: totalLimit?.dailyKurus ?? null,
      totalRemainingKurus: totalLimit ? Math.max(0, totalLimit.dailyKurus - spent.totalKurus) : null,
    },
    salePoints: salePoints.map((sp) => {
      const limit = dailyLimits.find((l) => l.salePointId === sp.id)
      const r = remainingFor({ balanceKurus, salePointId: sp.id, limits: dailyLimits, spentToday: spent })
      return {
        id: sp.id,
        name: sp.name,
        spentTodayKurus: spent.bySalePoint[sp.id] ?? 0,
        limitKurus: limit?.dailyKurus ?? null,
        remainingKurus: r.salePointDailyKurus,
      }
    }),
    cards: cards.map((c) => ({
      id: c.id,
      label: maskUid(c.uid),
      status: c.status,
      assignedAt: c.assignedAt,
      blockedAt: c.blockedAt,
    })),
    prefs: pref
      ? {
          notifyTopUp: pref.notifyTopUp,
          notifyEachSale: pref.notifyEachSale,
          lowBalanceKurus: pref.lowBalance === null ? null : toKurus(pref.lowBalance),
        }
      : DEFAULT_PARENT_PREFS,
  }
}

const ENTRY_LABELS: Record<WalletEntryType, string> = {
  OPENING: "Açılış bakiyesi",
  TOPUP: "Bakiye yükleme",
  TOPUP_VOID: "Yükleme iptali",
  SALE: "Harcama",
  SALE_VOID: "Harcama iptali (iade)",
  ADJUST: "Düzeltme",
  REFUND: "Bakiye iadesi",
  TRANSFER_IN: "Kardeşten aktarım",
  TRANSFER_OUT: "Kardeşe aktarım",
}

const CHANNEL_LABELS: Record<string, string> = {
  VPOS: "Kredi kartı (uygulama)",
  CASH: "Nakit",
  BANK_TRANSFER: "Havale / EFT",
  CARD_TERMINAL: "Okuldaki POS cihazı",
  OTHER: "Diğer",
  MIGRATION: "Eski sistemden aktarım",
}

export type ParentHistoryEntry = {
  id: string
  type: WalletEntryType
  label: string
  at: string
  amountKurus: number
  balanceAfterKurus: number
  salePointName: string | null
  channelLabel: string | null
  items: { name: string; quantity: number; lineKurus: number }[]
}

export type ParentHistoryDay = {
  dayKey: string
  spentKurus: number
  loadedKurus: number
  /** Gün içinde alan bazında harcama */
  bySalePoint: { name: string; spentKurus: number }[]
  entries: ParentHistoryEntry[]
}

/**
 * Gün gün hareketler (en yeni gün önce). Harcamalarda alan ve ürünler, yüklemelerde ödeme yolu.
 * Personelin iç notları veliye gösterilmez.
 */
export async function parentWalletHistory(studentId: string, days: number, now = new Date()): Promise<ParentHistoryDay[]> {
  const wallet = await prisma.wallet.findUnique({ where: { studentId }, select: { id: true } })
  if (!wallet) return []
  const span = Math.min(Math.max(1, Math.floor(days) || 30), HISTORY_MAX_DAYS)
  const today = istanbulDay(now)
  const from = new Date(today.start.getTime() - (span - 1) * 24 * 60 * 60 * 1000)
  const entries = await prisma.walletEntry.findMany({
    where: { walletId: wallet.id, createdAt: { gte: from, lt: today.end } },
    orderBy: { createdAt: "desc" },
    take: 2000,
    include: {
      salePoint: { select: { name: true } },
      sale: { select: { soldAt: true, items: { select: { nameSnapshot: true, quantity: true, lineTotal: true } } } },
    },
  })

  const byDay = new Map<string, ParentHistoryDay>()
  for (const e of entries) {
    // Çevrimdışı satış kasada yapıldığı güne yazılır
    const at = e.sale?.soldAt ?? e.createdAt
    const key = istanbulDay(at).key
    let day = byDay.get(key)
    if (!day) {
      day = { dayKey: key, spentKurus: 0, loadedKurus: 0, bySalePoint: [], entries: [] }
      byDay.set(key, day)
    }
    const amountKurus = toKurus(e.amount)
    if (e.type === "SALE" || e.type === "SALE_VOID") {
      day.spentKurus -= amountKurus
      const name = e.salePoint?.name ?? "Diğer"
      const row = day.bySalePoint.find((r) => r.name === name)
      if (row) row.spentKurus -= amountKurus
      else day.bySalePoint.push({ name, spentKurus: -amountKurus })
    } else if (e.type === "TOPUP" || e.type === "TOPUP_VOID") {
      day.loadedKurus += amountKurus
    }
    day.entries.push({
      id: e.id,
      type: e.type,
      label: ENTRY_LABELS[e.type],
      at: at.toISOString(),
      amountKurus,
      balanceAfterKurus: toKurus(e.balanceAfter),
      salePointName: e.salePoint?.name ?? null,
      channelLabel: e.channel ? (CHANNEL_LABELS[e.channel] ?? null) : null,
      items:
        e.type === "SALE"
          ? (e.sale?.items ?? []).map((i) => ({ name: i.nameSnapshot, quantity: i.quantity, lineKurus: toKurus(i.lineTotal) }))
          : [],
    })
  }
  return [...byDay.values()]
    .map((d) => ({ ...d, bySalePoint: d.bySalePoint.filter((r) => r.spentKurus !== 0) }))
    .sort((a, b) => (a.dayKey < b.dayKey ? 1 : -1))
}

export async function saveParentPrefs(parentId: string, walletId: string, prefs: ParentPrefs) {
  const data = {
    notifyTopUp: prefs.notifyTopUp,
    notifyEachSale: prefs.notifyEachSale,
    lowBalance: prefs.lowBalanceKurus === null ? null : fromKurus(prefs.lowBalanceKurus),
  }
  await prisma.walletParentPref.upsert({
    where: { parentId_walletId: { parentId, walletId } },
    create: { parentId, walletId, ...data },
    update: data,
  })
}
