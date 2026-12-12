import { prisma } from "@/lib/prisma"
import { istanbulDay } from "./day"
import { toKurus } from "./money"

/** Ekranlar için okuma sorguları. Tutarlar istemciye kuruş (tam sayı) olarak gider. */

export async function staffNameMap(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))]
  if (!unique.length) return new Map()
  const rows = await prisma.staff.findMany({
    where: { id: { in: unique } },
    select: { id: true, firstName: true, lastName: true },
  })
  return new Map(rows.map((r) => [r.id, `${r.firstName} ${r.lastName}`.trim()]))
}

/** Aktif akademik yıldaki sınıf adı (ör. "7/B"); yoksa kayıttaki sınıf düzeyi */
async function currentClassNames(studentIds: string[]): Promise<Map<string, string>> {
  if (!studentIds.length) return new Map()
  const rows = await prisma.classStudent.findMany({
    where: { studentId: { in: studentIds }, class: { academicYear: { isActive: true } } },
    select: { studentId: true, class: { select: { name: true } } },
  })
  return new Map(rows.map((r) => [r.studentId, r.class.name]))
}

export type StudentWalletRow = {
  id: string
  firstName: string
  lastName: string
  tcNumber: string
  className: string
  balanceKurus: number | null
  walletStatus: string | null
  paymentCode: string | null
  activeCards: number
  /** Okuldan ayrılmış ama cüzdanı kapatılmamış (iade bekleyen) */
  left: boolean
}

const LIST_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  tcNumber: true,
  grade: true,
  wallet: { select: { balance: true, status: true, paymentCode: true } },
  _count: { select: { cards: { where: { status: "ACTIVE" as const } } } },
}

/** Okuldaki öğrenciler ve cüzdan özetleri; ayrılmış olup cüzdanı hâlâ açık olanlar da (iade için) */
export async function listStudentWallets(): Promise<StudentWalletRow[]> {
  const [active, left] = await Promise.all([
    prisma.student.findMany({ select: LIST_SELECT, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] }),
    prisma.student.findMany({
      where: { leftAt: { not: null }, wallet: { status: { not: "CLOSED" } } },
      select: LIST_SELECT,
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ])
  const leftIds = new Set(left.map((s) => s.id))
  const students = [...active, ...left]
  const classes = await currentClassNames(students.map((s) => s.id))
  return students.map((s) => ({
    id: s.id,
    firstName: s.firstName,
    lastName: s.lastName,
    tcNumber: s.tcNumber,
    className: classes.get(s.id) ?? s.grade,
    balanceKurus: s.wallet ? toKurus(s.wallet.balance) : null,
    walletStatus: s.wallet?.status ?? null,
    paymentCode: s.wallet?.paymentCode ?? null,
    activeCards: s._count.cards,
    left: leftIds.has(s.id),
  }))
}

/** Aynı veli TC'sine bağlı diğer öğrenciler */
export async function siblingsOf(studentId: string) {
  const links = await prisma.parentStudent.findMany({ where: { studentId }, select: { parentTcNumber: true } })
  const tcs = [...new Set(links.map((l) => l.parentTcNumber).filter(Boolean))]
  if (!tcs.length) return []
  const others = await prisma.parentStudent.findMany({
    where: { parentTcNumber: { in: tcs }, studentId: { not: studentId } },
    select: { studentId: true },
    distinct: ["studentId"],
  })
  if (!others.length) return []
  const students = await prisma.student.findMany({
    where: { id: { in: others.map((o) => o.studentId) } },
    select: { id: true, firstName: true, lastName: true, wallet: { select: { balance: true, status: true } } },
  })
  return students.map((s) => ({
    id: s.id,
    name: `${s.firstName} ${s.lastName}`,
    balanceKurus: s.wallet ? toKurus(s.wallet.balance) : 0,
    walletStatus: s.wallet?.status ?? null,
  }))
}

export async function getStudentWalletDetail(studentId: string, now = new Date()) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { id: true, firstName: true, lastName: true, tcNumber: true, grade: true, leftAt: true },
  })
  if (!student) return null

  const [wallet, cards, salePoints, classes, siblings] = await Promise.all([
    prisma.wallet.findUnique({ where: { studentId } }),
    prisma.card.findMany({ where: { studentId }, orderBy: { assignedAt: "desc" } }),
    prisma.salePoint.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true, isActive: true } }),
    currentClassNames([studentId]),
    siblingsOf(studentId),
  ])

  const day = istanbulDay(now)
  const [entries, topUps, limits, todaySales] = wallet
    ? await Promise.all([
        prisma.walletEntry.findMany({
          where: { walletId: wallet.id },
          orderBy: { createdAt: "desc" },
          take: 200,
          include: {
            salePoint: { select: { name: true } },
            topUp: { select: { receiptNo: true } },
            sale: { select: { items: { select: { nameSnapshot: true, quantity: true } } } },
          },
        }),
        prisma.topUp.findMany({ where: { walletId: wallet.id }, orderBy: { createdAt: "desc" }, take: 100 }),
        prisma.spendingLimit.findMany({ where: { walletId: wallet.id } }),
        prisma.sale.findMany({
          where: { walletId: wallet.id, status: "COMPLETED", soldAt: { gte: day.start, lt: day.end } },
          select: { salePointId: true, total: true },
        }),
      ])
    : [[], [], [], []]

  const names = await staffNameMap([
    ...cards.flatMap((c) => [c.assignedById, c.blockedById]),
    ...topUps.flatMap((t) => [t.staffId, t.approvedById, t.voidedById]),
    ...limits.map((l) => l.setByStaffId),
  ])

  const spentBySalePoint: Record<string, number> = {}
  let spentTotal = 0
  for (const s of todaySales) {
    const k = toKurus(s.total)
    spentTotal += k
    spentBySalePoint[s.salePointId] = (spentBySalePoint[s.salePointId] ?? 0) + k
  }

  return {
    student: {
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      tcNumber: student.tcNumber,
      className: classes.get(student.id) ?? student.grade,
      leftAt: student.leftAt,
    },
    wallet: wallet
      ? {
          id: wallet.id,
          balanceKurus: toKurus(wallet.balance),
          status: wallet.status,
          paymentCode: wallet.paymentCode,
          closedAt: wallet.closedAt,
        }
      : null,
    cards: cards.map((c) => ({
      id: c.id,
      uid: c.uid,
      status: c.status,
      assignedAt: c.assignedAt,
      assignedBy: c.assignedById ? names.get(c.assignedById) ?? null : null,
      blockedAt: c.blockedAt,
      blockedBy: c.blockedById ? names.get(c.blockedById) ?? null : null,
      blockReason: c.blockReason,
    })),
    salePoints,
    limits: limits.map((l) => ({
      salePointId: l.salePointId,
      dailyKurus: toKurus(l.dailyAmount),
      setBy: l.setByParentId ? "Veli" : l.setByStaffId ? names.get(l.setByStaffId) ?? "Personel" : null,
      updatedAt: l.updatedAt,
    })),
    today: { spentTotalKurus: spentTotal, spentBySalePoint },
    entries: entries.map((e) => ({
      id: e.id,
      type: e.type,
      amountKurus: toKurus(e.amount),
      balanceAfterKurus: toKurus(e.balanceAfter),
      channel: e.channel,
      salePoint: e.salePoint?.name ?? null,
      receiptNo: e.topUp?.receiptNo ?? null,
      topUpId: e.topUpId,
      saleId: e.saleId,
      items: e.sale?.items.map((i) => `${i.quantity > 1 ? `${i.quantity}× ` : ""}${i.nameSnapshot}`).join(", ") ?? null,
      actorName: e.actorName,
      note: e.note,
      createdAt: e.createdAt,
    })),
    topUps: topUps.map((t) => topUpDto(t, names)),
    siblings,
  }
}

type TopUpRow = {
  id: string
  channel: string
  amount: { toString(): string }
  status: string
  receiptNo: number
  documentNo: string | null
  transactionDate: Date | null
  note: string | null
  batchId: string | null
  staffId: string | null
  approvedById: string | null
  approvedAt: Date | null
  voidedById: string | null
  voidedAt: Date | null
  voidReason: string | null
  createdAt: Date
}

export function topUpDto(t: TopUpRow, names: Map<string, string>) {
  return {
    id: t.id,
    channel: t.channel,
    amountKurus: toKurus(t.amount.toString()),
    status: t.status,
    receiptNo: t.receiptNo,
    documentNo: t.documentNo,
    transactionDate: t.transactionDate,
    note: t.note,
    batchId: t.batchId,
    staffId: t.staffId,
    staffName: t.staffId ? names.get(t.staffId) ?? null : null,
    approvedBy: t.approvedById ? names.get(t.approvedById) ?? null : null,
    approvedAt: t.approvedAt,
    voidedBy: t.voidedById ? names.get(t.voidedById) ?? null : null,
    voidedAt: t.voidedAt,
    voidReason: t.voidReason,
    createdAt: t.createdAt,
  }
}

export type TopUpDto = ReturnType<typeof topUpDto>
