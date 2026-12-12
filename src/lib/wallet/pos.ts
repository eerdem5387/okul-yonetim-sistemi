import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import type { NextRequest } from "next/server"
import type { Terminal } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { istanbulDay } from "./day"
import { toKurus } from "./money"
import { remainingFor, sumSpent, type DailyLimit } from "./rules"
import { getWalletSettings } from "./settings"

/**
 * Kasa bilgisayarları: eşleştirme, cihaz anahtarı ve kasanın yerel önbelleği için veri.
 *
 * Kasa iki kimlikle çalışır: bilgisayarın eşleştirme anahtarı (X-Terminal-Key, her istekte) ve
 * satışı yapan kasiyerin personel oturumu. Kasa yalnızca eşleştirildiği alana satış yazar.
 */

export const TERMINAL_KEY_HEADER = "x-terminal-key"
export const PAIRING_CODE_TTL_MS = 30 * 60_000
/** Kasiyer, kendi yaptığı satışı bu süre içinde kasadan iptal edebilir; sonrası öğrenci işleri */
export const POS_VOID_WINDOW_MS = 10 * 60_000

const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex")
}

/** 8 haneli, okunması kolay tek kullanımlık eşleştirme kodu (ör. "K7Q2-M9XA") */
export function generatePairingCode(): string {
  const bytes = randomBytes(8)
  let code = ""
  for (const b of bytes) code += CODE_ALPHABET[b % CODE_ALPHABET.length]
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

export function normalizePairingCode(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^0-9A-Z]/g, "")
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean
}

export function generateDeviceKey(): string {
  return randomBytes(32).toString("base64url")
}

/** İstekteki cihaz anahtarından etkin kasa bilgisayarını bulur */
export async function resolveTerminal(request: NextRequest): Promise<(Terminal & { salePoint: { id: string; code: string; name: string; isActive: boolean } }) | null> {
  const key = request.headers.get(TERMINAL_KEY_HEADER)?.trim()
  if (!key || key.length < 20 || key.length > 200) return null
  const hash = sha256(key)
  const terminal = await prisma.terminal.findUnique({
    where: { deviceKeyHash: hash },
    include: { salePoint: { select: { id: true, code: true, name: true, isActive: true } } },
  })
  if (!terminal || !terminal.isActive || !terminal.deviceKeyHash) return null
  // Özet zaten benzersiz alan üzerinden bulundu; sabit zamanlı karşılaştırma ek önlem
  const a = Buffer.from(terminal.deviceKeyHash)
  const b = Buffer.from(hash)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return terminal
}

export async function touchTerminal(terminalId: string, appVersion: string | null) {
  await prisma.terminal
    .update({
      where: { id: terminalId },
      data: { lastSeenAt: new Date(), ...(appVersion ? { appVersion: appVersion.slice(0, 40) } : {}) },
    })
    .catch(() => undefined)
}

/** Kart okutulunca kasada gösterilen öğrenci özeti: bakiye ve bu alandaki kalan limit */
export async function cardSnapshot(uid: string, salePointId: string, now = new Date()) {
  const card = await prisma.card.findUnique({
    where: { uid },
    include: {
      student: {
        select: { id: true, firstName: true, lastName: true, grade: true, leftAt: true, wallet: true },
      },
    },
  })
  if (!card) return null
  const wallet = card.student.wallet
  const day = istanbulDay(now)
  const [sales, limits, cls] = await Promise.all([
    wallet
      ? prisma.sale.findMany({
          where: { walletId: wallet.id, status: "COMPLETED", soldAt: { gte: day.start, lt: day.end } },
          select: { salePointId: true, total: true },
        })
      : Promise.resolve([]),
    wallet ? prisma.spendingLimit.findMany({ where: { walletId: wallet.id } }) : Promise.resolve([]),
    prisma.classStudent.findFirst({
      where: { studentId: card.studentId, class: { academicYear: { isActive: true } } },
      select: { class: { select: { name: true } } },
    }),
  ])
  const balanceKurus = wallet ? toKurus(wallet.balance) : 0
  const dailyLimits: DailyLimit[] = limits.map((l) => ({ salePointId: l.salePointId, dailyKurus: toKurus(l.dailyAmount) }))
  const spent = sumSpent(sales.map((s) => ({ salePointId: s.salePointId, totalKurus: toKurus(s.total) })))
  const remaining = remainingFor({ balanceKurus, salePointId, limits: dailyLimits, spentToday: spent })
  return {
    cardStatus: card.status,
    student: {
      id: card.student.id,
      name: `${card.student.firstName} ${card.student.lastName}`,
      className: cls?.class.name ?? card.student.grade,
      left: !!card.student.leftAt,
    },
    walletStatus: wallet?.status ?? "ACTIVE",
    balanceKurus,
    remaining,
  }
}

/**
 * Kasanın yerel önbelleği. Kartlar ve cüzdanlar `since` sonrası değişenlerle artımlı gelir;
 * limitler, bugünkü harcamalar ve alanın ürünleri küçük olduğu için her seferinde tamamı gelir.
 */
export async function syncPayload(terminal: { salePointId: string }, since: Date | null, now = new Date()) {
  const changed = since ? { updatedAt: { gt: since } } : {}
  const day = istanbulDay(now)
  const [cards, wallets, limits, todaySales, categories, products, settings] = await Promise.all([
    prisma.card.findMany({ where: changed, select: { uid: true, studentId: true, status: true } }),
    prisma.wallet.findMany({
      where: changed,
      select: {
        studentId: true,
        balance: true,
        status: true,
        student: { select: { firstName: true, lastName: true, grade: true, leftAt: true } },
      },
    }),
    prisma.spendingLimit.findMany({ select: { salePointId: true, dailyAmount: true, wallet: { select: { studentId: true } } } }),
    prisma.sale.groupBy({
      by: ["walletId", "salePointId"],
      where: { status: "COMPLETED", soldAt: { gte: day.start, lt: day.end } },
      _sum: { total: true },
    }),
    prisma.productCategory.findMany({
      where: { salePointId: terminal.salePointId },
      select: { id: true, name: true, vatRate: true, sortOrder: true, isActive: true },
    }),
    prisma.product.findMany({
      where: { salePointId: terminal.salePointId },
      select: { id: true, name: true, categoryId: true, price: true, barcode: true, isActive: true, sortOrder: true },
    }),
    getWalletSettings(),
  ])

  // Kart sahibi öğrenciler cüzdanı olmasa da bilinmeli (ad, sınıf)
  const studentIds = [...new Set(cards.map((c) => c.studentId))].filter((id) => !wallets.some((w) => w.studentId === id))
  const [extraStudents, classes, walletOwners] = await Promise.all([
    studentIds.length
      ? prisma.student.findMany({
          where: { id: { in: studentIds }, OR: [{ leftAt: null }, { leftAt: { not: null } }] },
          select: { id: true, firstName: true, lastName: true, grade: true, leftAt: true },
        })
      : Promise.resolve([]),
    prisma.classStudent.findMany({
      where: {
        studentId: { in: [...new Set([...cards.map((c) => c.studentId), ...wallets.map((w) => w.studentId)])] },
        class: { academicYear: { isActive: true } },
      },
      select: { studentId: true, class: { select: { name: true } } },
    }),
    todaySales.length
      ? prisma.wallet.findMany({ where: { id: { in: [...new Set(todaySales.map((s) => s.walletId))] } }, select: { id: true, studentId: true } })
      : Promise.resolve([]),
  ])
  const className = new Map(classes.map((c) => [c.studentId, c.class.name]))
  const studentOfWallet = new Map(walletOwners.map((w) => [w.id, w.studentId]))

  return {
    serverTime: now.toISOString(),
    dayKey: day.key,
    full: !since,
    offlineDailyCapKurus: settings.offlineDailyCapKurus,
    cards,
    students: [
      ...wallets.map((w) => ({
        id: w.studentId,
        name: `${w.student.firstName} ${w.student.lastName}`,
        className: className.get(w.studentId) ?? w.student.grade,
        left: !!w.student.leftAt,
        balanceKurus: toKurus(w.balance),
        walletStatus: w.status,
        hasWallet: true,
      })),
      ...extraStudents.map((s) => ({
        id: s.id,
        name: `${s.firstName} ${s.lastName}`,
        className: className.get(s.id) ?? s.grade,
        left: !!s.leftAt,
        balanceKurus: 0,
        walletStatus: "ACTIVE",
        hasWallet: false,
      })),
    ],
    limits: limits.map((l) => ({ studentId: l.wallet.studentId, salePointId: l.salePointId, dailyKurus: toKurus(l.dailyAmount) })),
    spentToday: todaySales
      .filter((s) => studentOfWallet.has(s.walletId))
      .map((s) => ({
        studentId: studentOfWallet.get(s.walletId)!,
        salePointId: s.salePointId,
        totalKurus: s._sum.total ? toKurus(s._sum.total) : 0,
      })),
    categories: categories.map((c) => ({ ...c, vatRate: Number(c.vatRate) })),
    products: products.map((p) => ({ ...p, price: undefined, priceKurus: toKurus(p.price) })),
  }
}
