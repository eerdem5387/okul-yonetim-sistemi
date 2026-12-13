/**
 * Cüzdan servisi: bakiyeyi değiştiren her işlem buradan geçer.
 *
 * Kurallar:
 *  - Her işlem tek veritabanı işlemidir (transaction) ve cüzdan satırını kilitler (SELECT … FOR UPDATE).
 *    Aynı öğrenciye iki kasadan aynı anda satış gelse bile biri diğerini bekler; bakiye ve limit kilit
 *    altında kontrol edilir.
 *  - Her defter hareketinin tekil bir anahtarı vardır (idempotencyKey). Aynı istek iki kez gelirse
 *    (çift tıklama, kasanın yeniden göndermesi, bankanın iki kez bildirmesi) ikinci kez yazılmaz.
 *    Anahtar kontrolü kilit alındıktan sonra yapılır; böylece eşzamanlı iki kopya da yakalanır.
 *  - Defter satırları değiştirilmez; iptal ve düzeltme ters kayıtla yapılır.
 *  - Tutarlar kuruş (tamsayı) olarak hesaplanır, veritabanına TL Decimal olarak yazılır.
 */
import {
  Prisma,
  type Card,
  type Sale,
  type TopUp,
  type Wallet,
  type WalletChannel,
  type WalletEntry,
  type WalletEntryType,
} from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { istanbulDay } from "./day"
import { WalletError } from "./errors"
import { fromKurus, toKurus } from "./money"
import {
  applyEntry,
  buildCart,
  checkCharge,
  generatePaymentCode,
  normalizeCardUid,
  sumSpent,
  type CartLineInput,
  type ChargeDecision,
  type DailyLimit,
} from "./rules"
import { getWalletSettings, type WalletSettingsKurus } from "./settings"

type Tx = Prisma.TransactionClient

const TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 }

export type WalletActor = {
  id: string | null
  type: "staff" | "parent" | "terminal" | "system"
  name: string | null
}

// ── Ortak yardımcılar ───────────────────────────────────────────────────────

type LockedWallet = { id: string; studentId: string; status: string; balanceKurus: number }

async function lockWallet(tx: Tx, walletId: string): Promise<LockedWallet> {
  const rows = await tx.$queryRaw<{ id: string; studentId: string; status: string; balance: Prisma.Decimal }[]>`
    SELECT "id", "studentId", "status"::text AS "status", "balance"
    FROM "wallets" WHERE "id" = ${walletId} FOR UPDATE`
  const row = rows[0]
  if (!row) throw new WalletError("WALLET_NOT_FOUND", "Cüzdan bulunamadı.")
  return { id: row.id, studentId: row.studentId, status: row.status, balanceKurus: toKurus(row.balance) }
}

function assertActive(wallet: { status: string }) {
  if (wallet.status !== "ACTIVE") {
    throw new WalletError("WALLET_INACTIVE", wallet.status === "CLOSED" ? "Cüzdan kapatılmış." : "Cüzdan dondurulmuş.")
  }
}

type EntryInput = {
  type: WalletEntryType
  amountKurus: number
  idempotencyKey: string
  actor: WalletActor
  channel?: WalletChannel | null
  salePointId?: string | null
  saleId?: string | null
  topUpId?: string | null
  reversesId?: string | null
  note?: string | null
  allowNegative?: boolean
}

/** Defter satırını yazar ve cüzdan özet bakiyesini aynı işlemde günceller. wallet kilitli olmalı. */
async function appendEntry(tx: Tx, wallet: LockedWallet, input: EntryInput): Promise<WalletEntry> {
  const next = applyEntry(wallet.balanceKurus, input.amountKurus, { allowNegative: input.allowNegative })
  await tx.wallet.update({ where: { id: wallet.id }, data: { balance: fromKurus(next) } })
  const entry = await tx.walletEntry.create({
    data: {
      walletId: wallet.id,
      type: input.type,
      amount: fromKurus(input.amountKurus),
      balanceAfter: fromKurus(next),
      channel: input.channel ?? null,
      salePointId: input.salePointId ?? null,
      saleId: input.saleId ?? null,
      topUpId: input.topUpId ?? null,
      reversesId: input.reversesId ?? null,
      idempotencyKey: input.idempotencyKey,
      actorId: input.actor.id,
      actorType: input.actor.type,
      actorName: input.actor.name,
      note: input.note ?? null,
    },
  })
  wallet.balanceKurus = next
  return entry
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
}

function requireText(value: string | null | undefined, code: "REASON_REQUIRED" | "NOTE_REQUIRED", message: string) {
  const text = value?.trim()
  if (!text) throw new WalletError(code, message)
  return text
}

function requireKey(key: string) {
  const k = key?.trim()
  if (!k || k.length > 120) throw new WalletError("INVALID_KEY", "İşlem anahtarı geçersiz.")
  return k
}

function assertPositiveKurus(amountKurus: number) {
  if (!Number.isSafeInteger(amountKurus) || amountKurus <= 0) {
    throw new WalletError("INVALID_AMOUNT", "Tutar sıfırdan büyük olmalı.")
  }
}

/** Öğrencinin cüzdanı; yoksa açılır. İşlem (transaction) dışında çağrılır. */
export async function getOrCreateWallet(studentId: string): Promise<Wallet> {
  const existing = await prisma.wallet.findUnique({ where: { studentId } })
  if (existing) return existing
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true } })
  if (!student) throw new WalletError("STUDENT_NOT_FOUND", "Öğrenci bulunamadı.")
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await prisma.wallet.create({ data: { studentId, paymentCode: generatePaymentCode() } })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      // Aynı anda başka bir istek açmış olabilir; ya da ödeme kodu çakıştı (yeniden denenir)
      const again = await prisma.wallet.findUnique({ where: { studentId } })
      if (again) return again
    }
  }
  throw new Error("Cüzdan oluşturulamadı: ödeme kodu üretilemedi.")
}

// ── Elle yükleme (öğrenci işleri) ───────────────────────────────────────────

export const MANUAL_CHANNELS = ["CASH", "BANK_TRANSFER", "CARD_TERMINAL", "OTHER"] as const
export type ManualChannel = (typeof MANUAL_CHANNELS)[number]

export type ManualTopUpInput = {
  studentId: string
  amountKurus: number
  channel: ManualChannel
  documentNo?: string | null
  transactionDate?: Date | null
  note?: string | null
  batchId?: string | null
  idempotencyKey: string
  actor: WalletActor
  /** İşlemi yapan, onay sınırını aşan yüklemeyi kendisi onaylayabilir mi (wallet.approve) */
  canApprove: boolean
  settings?: WalletSettingsKurus
}

export type TopUpResult = { topUp: TopUp; balanceKurus: number; duplicate: boolean }

export async function createManualTopUp(input: ManualTopUpInput): Promise<TopUpResult> {
  if (!MANUAL_CHANNELS.includes(input.channel)) throw new WalletError("INVALID_CHANNEL", "Ödeme yöntemi geçersiz.")
  assertPositiveKurus(input.amountKurus)
  const settings = input.settings ?? (await getWalletSettings())
  if (input.amountKurus > settings.manualTopUpMaxKurus) {
    throw new WalletError("AMOUNT_TOO_LARGE", "Tutar tek seferde yüklenebilecek sınırın üstünde.")
  }
  const documentNo = input.documentNo?.trim() || null
  if ((input.channel === "BANK_TRANSFER" || input.channel === "CARD_TERMINAL") && !documentNo) {
    throw new WalletError("DOCUMENT_REQUIRED", "Dekont veya slip numarası zorunlu.")
  }
  const note = input.note?.trim() || null
  if (input.channel === "OTHER" && !note) throw new WalletError("NOTE_REQUIRED", "Açıklama zorunlu.")
  const key = requireKey(input.idempotencyKey)

  const replay = await prisma.topUp.findUnique({ where: { idempotencyKey: key } })
  if (replay) return { topUp: replay, balanceKurus: await currentBalance(replay.walletId), duplicate: true }

  const wallet = await getOrCreateWallet(input.studentId)
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, wallet.id)
    const again = await tx.topUp.findUnique({ where: { idempotencyKey: key } })
    if (again) return { topUp: again, balanceKurus: locked.balanceKurus, duplicate: true }
    assertActive(locked)

    if (documentNo) {
      const dup = await tx.topUp.findFirst({
        where: { channel: input.channel, documentNo, status: { in: ["COMPLETED", "AWAITING_APPROVAL", "PENDING"] } },
        select: { id: true, receiptNo: true, walletId: true },
      })
      if (dup) {
        throw new WalletError("DUPLICATE_DOCUMENT", "Bu belge numarasıyla daha önce yükleme yapılmış.", {
          topUpId: dup.id,
          receiptNo: dup.receiptNo,
        })
      }
    }

    const aboveThreshold = input.amountKurus > settings.approvalThresholdKurus
    const needsApproval = aboveThreshold && !input.canApprove
    const now = new Date()
    const topUp = await tx.topUp.create({
      data: {
        walletId: locked.id,
        channel: input.channel,
        amount: fromKurus(input.amountKurus),
        status: needsApproval ? "AWAITING_APPROVAL" : "COMPLETED",
        documentNo,
        transactionDate: input.transactionDate ?? null,
        note,
        batchId: input.batchId ?? null,
        idempotencyKey: key,
        staffId: input.actor.id,
        approvedById: aboveThreshold && !needsApproval ? input.actor.id : null,
        approvedAt: aboveThreshold && !needsApproval ? now : null,
      },
    })
    if (!needsApproval) {
      await appendEntry(tx, locked, {
        type: "TOPUP",
        amountKurus: input.amountKurus,
        channel: input.channel,
        topUpId: topUp.id,
        idempotencyKey: `topup:${topUp.id}`,
        actor: input.actor,
        note,
      })
    }
    return { topUp, balanceKurus: locked.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

/** Onay sınırını aşan yüklemeyi ikinci bir yetkili onaylar; bakiyeye o zaman geçer. */
export async function approveTopUp(input: { topUpId: string; actor: WalletActor }): Promise<TopUpResult> {
  const found = await prisma.topUp.findUnique({ where: { id: input.topUpId }, select: { walletId: true } })
  if (!found) throw new WalletError("TOPUP_NOT_FOUND", "Yükleme bulunamadı.")
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, found.walletId)
    const topUp = await tx.topUp.findUniqueOrThrow({ where: { id: input.topUpId } })
    if (topUp.status !== "AWAITING_APPROVAL") {
      throw new WalletError("INVALID_STATUS", "Bu yükleme onay beklemiyor.")
    }
    if (topUp.staffId && topUp.staffId === input.actor.id) {
      throw new WalletError("SAME_PERSON", "Yüklemeyi yapan kişi kendi yüklemesini onaylayamaz.")
    }
    assertActive(locked)
    await appendEntry(tx, locked, {
      type: "TOPUP",
      amountKurus: toKurus(topUp.amount),
      channel: topUp.channel,
      topUpId: topUp.id,
      idempotencyKey: `topup:${topUp.id}`,
      actor: input.actor,
      note: topUp.note,
    })
    const updated = await tx.topUp.update({
      where: { id: topUp.id },
      data: { status: "COMPLETED", approvedById: input.actor.id, approvedAt: new Date() },
    })
    return { topUp: updated, balanceKurus: locked.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

/**
 * Yüklemeyi iptal eder. Onay bekleyen yükleme yalnızca kapanır; tamamlanmış yüklemede ters kayıt yazılır.
 * Tamamlanmış yükleme aynı gün içinde iptal edilebilir; sonrası (veya kapanışı yapılmış nakit) için
 * canVoidPastDay (wallet.approve) gerekir. Bakiye harcanmışsa iptal edilemez (düzeltme kullanılır).
 */
export async function voidTopUp(input: {
  topUpId: string
  reason: string
  actor: WalletActor
  canVoidPastDay: boolean
  now?: Date
}): Promise<TopUpResult> {
  const reason = requireText(input.reason, "REASON_REQUIRED", "İptal gerekçesi zorunlu.")
  const found = await prisma.topUp.findUnique({ where: { id: input.topUpId }, select: { walletId: true } })
  if (!found) throw new WalletError("TOPUP_NOT_FOUND", "Yükleme bulunamadı.")
  const now = input.now ?? new Date()
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, found.walletId)
    const topUp = await tx.topUp.findUniqueOrThrow({ where: { id: input.topUpId } })
    const voidData = { status: "VOIDED" as const, voidedById: input.actor.id, voidedAt: now, voidReason: reason }

    if (topUp.status === "AWAITING_APPROVAL") {
      const updated = await tx.topUp.update({ where: { id: topUp.id }, data: voidData })
      return { topUp: updated, balanceKurus: locked.balanceKurus, duplicate: false }
    }
    if (topUp.status !== "COMPLETED") throw new WalletError("INVALID_STATUS", "Bu yükleme iptal edilemez.")
    if (topUp.channel === "VPOS") {
      throw new WalletError("VPOS_NOT_SUPPORTED", "Sanal POS yüklemesi banka üzerinden iade edilir.")
    }
    const dayKey = istanbulDay(topUp.createdAt).key
    if (!input.canVoidPastDay) {
      if (dayKey !== istanbulDay(now).key) {
        throw new WalletError("VOID_WINDOW_PASSED", "Yükleme yalnızca yapıldığı gün iptal edilebilir.")
      }
      if (topUp.channel === "CASH" && topUp.staffId) {
        const closed = await tx.cashSession.findFirst({
          where: { staffId: topUp.staffId, date: dayKey, closedAt: { not: null } },
          select: { id: true },
        })
        if (closed) throw new WalletError("CASH_SESSION_CLOSED", "Bu günün nakit kapanışı yapılmış.")
      }
    }
    const original = await tx.walletEntry.findUniqueOrThrow({ where: { idempotencyKey: `topup:${topUp.id}` } })
    await appendEntry(tx, locked, {
      type: "TOPUP_VOID",
      amountKurus: -toKurus(topUp.amount),
      channel: topUp.channel,
      topUpId: topUp.id,
      reversesId: original.id,
      idempotencyKey: `topup-void:${topUp.id}`,
      actor: input.actor,
      note: reason,
    })
    const updated = await tx.topUp.update({ where: { id: topUp.id }, data: voidData })
    return { topUp: updated, balanceKurus: locked.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

// ── Sanal POS (veli uygulaması) ─────────────────────────────────────────────

/**
 * Banka ödemeyi onayladı: bakiye yüklenir. Aynı sonuç iki kez gelse de (tarayıcı dönüşü + durum sorgusu)
 * bir kez yazılır. Süresi dolup "başarısız" sayılan ödeme sonradan onaylı çıkarsa yine yüklenir.
 * Para bankadan çekildiği için cüzdan dondurulmuş olsa da bakiyeye yazılır (harcama zaten engelli).
 */
export async function completeVposTopUp(input: {
  topUpId: string
  authCode: string | null
  response: Prisma.InputJsonValue
}): Promise<TopUpResult> {
  const found = await prisma.topUp.findUnique({ where: { id: input.topUpId }, select: { walletId: true } })
  if (!found) throw new WalletError("TOPUP_NOT_FOUND", "Yükleme bulunamadı.")
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, found.walletId)
    const topUp = await tx.topUp.findUniqueOrThrow({ where: { id: input.topUpId } })
    if (topUp.channel !== "VPOS") throw new WalletError("INVALID_CHANNEL", "Bu yükleme sanal POS yüklemesi değil.")
    if (topUp.status === "COMPLETED" || topUp.status === "VOIDED") {
      return { topUp, balanceKurus: locked.balanceKurus, duplicate: true }
    }
    await appendEntry(tx, locked, {
      type: "TOPUP",
      amountKurus: toKurus(topUp.amount),
      channel: "VPOS",
      topUpId: topUp.id,
      idempotencyKey: `topup:${topUp.id}`,
      actor: { id: topUp.parentId, type: "parent", name: "Veli (kartla)" },
    })
    const updated = await tx.topUp.update({
      where: { id: topUp.id },
      data: { status: "COMPLETED", vposAuthCode: input.authCode, vposResponse: input.response, approvedAt: new Date() },
    })
    return { topUp: updated, balanceKurus: locked.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

/** Banka ödemeyi onaylamadı (ya da süresi doldu): yükleme kapanır, bakiyeye dokunulmaz */
export async function failVposTopUp(input: { topUpId: string; response: Prisma.InputJsonValue }): Promise<TopUp | null> {
  const r = await prisma.topUp.updateMany({
    where: { id: input.topUpId, channel: "VPOS", status: "PENDING" },
    data: { status: "FAILED", vposResponse: input.response },
  })
  return r.count ? prisma.topUp.findUnique({ where: { id: input.topUpId } }) : null
}

/**
 * Banka iadeyi/iptali onayladıktan sonra defterde ters kayıt. Para bankada geri ödendiği için
 * bakiye o arada harcanmışsa eksiye düşmesine izin verilir (öğrenci işleri düzeltir).
 */
export async function reverseVposTopUp(input: {
  topUpId: string
  reason: string
  bankResponse: Prisma.InputJsonValue
  actor: WalletActor
}): Promise<TopUpResult> {
  const reason = requireText(input.reason, "REASON_REQUIRED", "İade gerekçesi zorunlu.")
  const found = await prisma.topUp.findUnique({ where: { id: input.topUpId }, select: { walletId: true } })
  if (!found) throw new WalletError("TOPUP_NOT_FOUND", "Yükleme bulunamadı.")
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, found.walletId)
    const topUp = await tx.topUp.findUniqueOrThrow({ where: { id: input.topUpId } })
    if (topUp.status === "VOIDED") return { topUp, balanceKurus: locked.balanceKurus, duplicate: true }
    if (topUp.channel !== "VPOS" || topUp.status !== "COMPLETED") {
      throw new WalletError("INVALID_STATUS", "Bu yükleme iade edilemez.")
    }
    const original = await tx.walletEntry.findUniqueOrThrow({ where: { idempotencyKey: `topup:${topUp.id}` } })
    await appendEntry(tx, locked, {
      type: "TOPUP_VOID",
      amountKurus: -toKurus(topUp.amount),
      channel: "VPOS",
      topUpId: topUp.id,
      reversesId: original.id,
      idempotencyKey: `topup-void:${topUp.id}`,
      actor: input.actor,
      note: reason,
      allowNegative: true,
    })
    const previous = (topUp.vposResponse ?? {}) as Prisma.JsonObject
    const updated = await tx.topUp.update({
      where: { id: topUp.id },
      data: {
        status: "VOIDED",
        voidedById: input.actor.id,
        voidedAt: new Date(),
        voidReason: reason,
        vposResponse: { ...previous, refund: input.bankResponse } as Prisma.InputJsonValue,
      },
    })
    return { topUp: updated, balanceKurus: locked.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

// ── Satış (kasa) ────────────────────────────────────────────────────────────

export type ChargeItemInput = {
  productId: string | null
  quantity: number
  /** Yalnızca çevrimdışı satışta: kasadaki ad, fiyat (kuruş) ve KDV; ürün sonradan değişmiş olabilir */
  name?: string
  unitKurus?: number
  vatRate?: number
}

export type ChargeInput = {
  salePointId: string
  cardUid: string
  items: ChargeItemInput[]
  /** Kasanın ürettiği tekil satış numarası */
  clientSaleId: string
  terminalId?: string | null
  cashierId?: string | null
  /** Çevrimdışı satış: kasada zaten yapılmış, sonradan gönderiliyor. Bakiye/limit engellemez. */
  offline?: boolean
  /** Kasadaki satış zamanı (yalnızca çevrimdışı satışta dikkate alınır) */
  soldAt?: Date
  actor: WalletActor
  now?: Date
}

export type ChargeResult = {
  sale: Sale
  balanceKurus: number
  decision: ChargeDecision | null
  duplicate: boolean
}

export async function chargeSale(input: ChargeInput): Promise<ChargeResult> {
  const clientSaleId = requireKey(input.clientSaleId)
  const offline = input.offline === true
  const now = input.now ?? new Date()

  const replay = await prisma.sale.findUnique({ where: { clientSaleId } })
  if (replay) return { sale: replay, balanceKurus: await currentBalance(replay.walletId), decision: null, duplicate: true }

  const salePoint = await prisma.salePoint.findUnique({ where: { id: input.salePointId } })
  if (!salePoint || (!salePoint.isActive && !offline)) {
    throw new WalletError("SALE_POINT_NOT_FOUND", "Satış alanı bulunamadı.")
  }

  const card = await findCard(input.cardUid)
  if (!offline && card.status !== "ACTIVE") {
    throw new WalletError("CARD_BLOCKED", card.status === "LOST" ? "Kart kayıp olarak bildirilmiş." : "Kart iptal edilmiş.")
  }

  const lines = await resolveCartLines(salePoint.id, input.items, offline)
  const cart = buildCart(lines)
  const soldAt = offline && input.soldAt && input.soldAt.getTime() <= now.getTime() + 5 * 60_000 ? input.soldAt : now

  const wallet = await getOrCreateWallet(card.studentId)
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, wallet.id)
    const again = await tx.sale.findUnique({ where: { clientSaleId } })
    if (again) return { sale: again, balanceKurus: locked.balanceKurus, decision: null, duplicate: true }
    if (!offline) assertActive(locked)

    const day = istanbulDay(soldAt)
    const [todaySales, limitRows] = await Promise.all([
      tx.sale.findMany({
        where: { walletId: locked.id, status: "COMPLETED", soldAt: { gte: day.start, lt: day.end } },
        select: { salePointId: true, total: true },
      }),
      tx.spendingLimit.findMany({ where: { walletId: locked.id }, select: { salePointId: true, dailyAmount: true } }),
    ])
    const limits: DailyLimit[] = limitRows.map((l) => ({ salePointId: l.salePointId, dailyKurus: toKurus(l.dailyAmount) }))
    const decision = checkCharge({
      balanceKurus: locked.balanceKurus,
      cartKurus: cart.totalKurus,
      salePointId: salePoint.id,
      limits,
      spentToday: sumSpent(todaySales.map((s) => ({ salePointId: s.salePointId, totalKurus: toKurus(s.total) }))),
    })
    if (!offline && !decision.ok) {
      throw new WalletError(decision.code, decision.message, { remaining: decision.remaining })
    }

    const sale = await tx.sale.create({
      data: {
        salePointId: salePoint.id,
        terminalId: input.terminalId ?? null,
        walletId: locked.id,
        cardId: card.id,
        cashierId: input.cashierId ?? null,
        total: fromKurus(cart.totalKurus),
        offline,
        clientSaleId,
        soldAt,
        items: {
          create: cart.lines.map((l) => ({
            productId: l.productId,
            nameSnapshot: l.name,
            unitPrice: fromKurus(l.unitKurus),
            quantity: l.quantity,
            lineTotal: fromKurus(l.lineKurus),
            vatRate: String(l.vatRate),
          })),
        },
      },
    })
    await appendEntry(tx, locked, {
      type: "SALE",
      amountKurus: -cart.totalKurus,
      salePointId: salePoint.id,
      saleId: sale.id,
      idempotencyKey: `sale:${sale.id}`,
      actor: input.actor,
      allowNegative: offline,
    })
    return { sale, balanceKurus: locked.balanceKurus, decision, duplicate: false }
  }, TX_OPTIONS)
}

async function findCard(rawUid: string): Promise<Card> {
  const uid = normalizeCardUid(rawUid)
  const card = await prisma.card.findUnique({ where: { uid } })
  if (!card) throw new WalletError("CARD_NOT_FOUND", "Bu kart hiçbir öğrenciye tanımlı değil.")
  return card
}

async function resolveCartLines(salePointId: string, items: ChargeItemInput[], offline: boolean): Promise<CartLineInput[]> {
  const ids = [...new Set(items.map((i) => i.productId).filter((id): id is string => !!id))]
  const products = ids.length
    ? await prisma.product.findMany({
        where: { id: { in: ids }, salePointId },
        include: { category: { select: { vatRate: true } } },
      })
    : []
  const byId = new Map(products.map((p) => [p.id, p]))

  return items.map((item) => {
    const product = item.productId ? byId.get(item.productId) : undefined
    if (offline && item.unitKurus !== undefined && item.name) {
      // Kasa o an hangi fiyatla sattıysa o geçerlidir
      return {
        productId: product ? product.id : null,
        name: item.name,
        unitKurus: item.unitKurus,
        quantity: item.quantity,
        vatRate: item.vatRate ?? (product?.category ? Number(product.category.vatRate) : 0),
      }
    }
    if (!product || (!offline && !product.isActive)) {
      throw new WalletError("PRODUCT_NOT_FOUND", "Ürün bulunamadı veya satıştan kaldırılmış.", {
        productId: item.productId,
      })
    }
    return {
      productId: product.id,
      name: product.name,
      unitKurus: toKurus(product.price),
      quantity: item.quantity,
      vatRate: product.category ? Number(product.category.vatRate) : 0,
    }
  })
}

/** Satışı iptal eder: tutar bakiyeye geri yazılır. Kimin, ne kadar süre içinde iptal edebileceği API'de denetlenir. */
export async function voidSale(input: { saleId: string; reason: string; actor: WalletActor }): Promise<ChargeResult> {
  const reason = requireText(input.reason, "REASON_REQUIRED", "İptal gerekçesi zorunlu.")
  const found = await prisma.sale.findUnique({ where: { id: input.saleId }, select: { walletId: true } })
  if (!found) throw new WalletError("SALE_NOT_FOUND", "Satış bulunamadı.")
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, found.walletId)
    const sale = await tx.sale.findUniqueOrThrow({ where: { id: input.saleId } })
    if (sale.status !== "COMPLETED") throw new WalletError("INVALID_STATUS", "Satış zaten iptal edilmiş.")
    const original = await tx.walletEntry.findUniqueOrThrow({ where: { idempotencyKey: `sale:${sale.id}` } })
    await appendEntry(tx, locked, {
      type: "SALE_VOID",
      amountKurus: toKurus(sale.total),
      salePointId: sale.salePointId,
      saleId: sale.id,
      reversesId: original.id,
      idempotencyKey: `sale-void:${sale.id}`,
      actor: input.actor,
      note: reason,
    })
    const updated = await tx.sale.update({
      where: { id: sale.id },
      data: { status: "VOIDED", voidedAt: new Date(), voidedById: input.actor.id, voidReason: reason },
    })
    return { sale: updated, balanceKurus: locked.balanceKurus, decision: null, duplicate: false }
  }, TX_OPTIONS)
}

// ── Düzeltme, iade, aktarım, açılış ─────────────────────────────────────────

export type EntryResult = { entry: WalletEntry | null; balanceKurus: number; duplicate: boolean }

/** Yetkili düzeltmesi (+/−). Gerekçe zorunlu; bakiye eksiye düşürülemez. */
export async function adjustBalance(input: {
  studentId: string
  amountKurus: number
  reason: string
  idempotencyKey: string
  actor: WalletActor
}): Promise<EntryResult> {
  const reason = requireText(input.reason, "REASON_REQUIRED", "Düzeltme gerekçesi zorunlu.")
  const key = `adjust:${requireKey(input.idempotencyKey)}`
  const wallet = await getOrCreateWallet(input.studentId)
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, wallet.id)
    const again = await tx.walletEntry.findUnique({ where: { idempotencyKey: key } })
    if (again) return { entry: again, balanceKurus: locked.balanceKurus, duplicate: true }
    const entry = await appendEntry(tx, locked, {
      type: "ADJUST",
      amountKurus: input.amountKurus,
      idempotencyKey: key,
      actor: input.actor,
      note: reason,
    })
    return { entry, balanceKurus: locked.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

/** Ayrılan / mezun olan öğrencinin kalan bakiyesini iade eder ve cüzdanı kapatır. */
export async function refundAndCloseWallet(input: {
  studentId: string
  note: string
  actor: WalletActor
}): Promise<EntryResult> {
  const note = requireText(input.note, "NOTE_REQUIRED", "İade açıklaması zorunlu (nakit / IBAN).")
  const wallet = await prisma.wallet.findUnique({ where: { studentId: input.studentId } })
  if (!wallet) throw new WalletError("WALLET_NOT_FOUND", "Öğrencinin cüzdanı yok.")
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, wallet.id)
    if (locked.status === "CLOSED") throw new WalletError("INVALID_STATUS", "Cüzdan zaten kapatılmış.")
    if (locked.balanceKurus < 0) {
      throw new WalletError("INVALID_STATUS", "Bakiye eksi; önce düzeltme yapılmalı.")
    }
    let entry: WalletEntry | null = null
    if (locked.balanceKurus > 0) {
      entry = await appendEntry(tx, locked, {
        type: "REFUND",
        amountKurus: -locked.balanceKurus,
        idempotencyKey: `refund:${locked.id}`,
        actor: input.actor,
        note,
      })
    }
    await tx.wallet.update({ where: { id: locked.id }, data: { status: "CLOSED", closedAt: new Date() } })
    return { entry, balanceKurus: locked.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

/** Aynı veliye bağlı kardeşler arasında bakiye aktarımı */
export async function transferBetweenSiblings(input: {
  fromStudentId: string
  toStudentId: string
  amountKurus: number
  idempotencyKey: string
  actor: WalletActor
  note?: string | null
}): Promise<{ fromBalanceKurus: number; toBalanceKurus: number; duplicate: boolean }> {
  assertPositiveKurus(input.amountKurus)
  if (input.fromStudentId === input.toStudentId) {
    throw new WalletError("SAME_WALLET", "Aynı öğrenciye aktarım yapılamaz.")
  }
  const key = requireKey(input.idempotencyKey)
  if (!(await areSiblings(input.fromStudentId, input.toStudentId))) {
    throw new WalletError("NOT_SIBLINGS", "Öğrenciler aynı veliye bağlı değil.")
  }
  const from = await prisma.wallet.findUnique({ where: { studentId: input.fromStudentId } })
  if (!from) throw new WalletError("WALLET_NOT_FOUND", "Gönderen öğrencinin cüzdanı yok.")
  const to = await getOrCreateWallet(input.toStudentId)

  return prisma.$transaction(async (tx) => {
    // Kilitler her zaman aynı sırayla alınır: karşılıklı aktarımda kilitlenme (deadlock) olmaz
    const [first, second] = from.id < to.id ? [from.id, to.id] : [to.id, from.id]
    const lockedFirst = await lockWallet(tx, first)
    const lockedSecond = await lockWallet(tx, second)
    const lockedFrom = lockedFirst.id === from.id ? lockedFirst : lockedSecond
    const lockedTo = lockedFirst.id === to.id ? lockedFirst : lockedSecond

    const again = await tx.walletEntry.findUnique({ where: { idempotencyKey: `transfer:${key}:out` } })
    if (again) {
      return { fromBalanceKurus: lockedFrom.balanceKurus, toBalanceKurus: lockedTo.balanceKurus, duplicate: true }
    }
    assertActive(lockedFrom)
    assertActive(lockedTo)
    const note = input.note?.trim() || null
    await appendEntry(tx, lockedFrom, {
      type: "TRANSFER_OUT",
      amountKurus: -input.amountKurus,
      idempotencyKey: `transfer:${key}:out`,
      actor: input.actor,
      note,
    })
    await appendEntry(tx, lockedTo, {
      type: "TRANSFER_IN",
      amountKurus: input.amountKurus,
      idempotencyKey: `transfer:${key}:in`,
      actor: input.actor,
      note,
    })
    return { fromBalanceKurus: lockedFrom.balanceKurus, toBalanceKurus: lockedTo.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

/** İki öğrenci aynı veliye (anne/baba/vasi TC'si) bağlı mı */
export async function areSiblings(studentA: string, studentB: string): Promise<boolean> {
  const rows = await prisma.parentStudent.findMany({
    where: { studentId: { in: [studentA, studentB] } },
    select: { studentId: true, parentTcNumber: true },
  })
  const tcsA = new Set(rows.filter((r) => r.studentId === studentA).map((r) => r.parentTcNumber))
  return rows.some((r) => r.studentId === studentB && tcsA.has(r.parentTcNumber))
}

/** Eski sistemden aktarılan açılış bakiyesi; cüzdan başına bir kez. */
export async function recordOpeningBalance(input: {
  studentId: string
  amountKurus: number
  actor: WalletActor
}): Promise<EntryResult> {
  if (!Number.isSafeInteger(input.amountKurus) || input.amountKurus < 0) {
    throw new WalletError("INVALID_AMOUNT", "Açılış bakiyesi eksi olamaz.")
  }
  const wallet = await getOrCreateWallet(input.studentId)
  return prisma.$transaction(async (tx) => {
    const locked = await lockWallet(tx, wallet.id)
    const key = `opening:${locked.id}`
    const existing = await tx.walletEntry.findUnique({ where: { idempotencyKey: key } })
    if (existing) {
      if (toKurus(existing.amount) === input.amountKurus) {
        return { entry: existing, balanceKurus: locked.balanceKurus, duplicate: true }
      }
      throw new WalletError("OPENING_EXISTS", "Bu öğrenciye farklı bir açılış bakiyesi zaten yazılmış.")
    }
    if (input.amountKurus === 0) return { entry: null, balanceKurus: locked.balanceKurus, duplicate: false }
    const entry = await appendEntry(tx, locked, {
      type: "OPENING",
      amountKurus: input.amountKurus,
      channel: "MIGRATION",
      idempotencyKey: key,
      actor: input.actor,
      note: "Eski sistemden aktarılan bakiye",
    })
    return { entry, balanceKurus: locked.balanceKurus, duplicate: false }
  }, TX_OPTIONS)
}

// ── Limitler ────────────────────────────────────────────────────────────────

/**
 * Günlük limiti koyar, değiştirir ya da kaldırır (amountKurus null).
 * salePointId null = toplam günlük limit.
 */
export async function setDailyLimit(input: {
  studentId: string
  salePointId: string | null
  amountKurus: number | null
  actor: WalletActor
}): Promise<void> {
  if (input.amountKurus !== null && (!Number.isSafeInteger(input.amountKurus) || input.amountKurus < 0)) {
    throw new WalletError("INVALID_AMOUNT", "Limit eksi olamaz.")
  }
  if (input.salePointId) {
    const sp = await prisma.salePoint.findUnique({ where: { id: input.salePointId }, select: { id: true } })
    if (!sp) throw new WalletError("SALE_POINT_NOT_FOUND", "Satış alanı bulunamadı.")
  }
  const wallet = await getOrCreateWallet(input.studentId)
  const setBy = {
    setByParentId: input.actor.type === "parent" ? input.actor.id : null,
    setByStaffId: input.actor.type === "staff" ? input.actor.id : null,
  }
  await prisma.$transaction(async (tx) => {
    await lockWallet(tx, wallet.id)
    const existing = await tx.spendingLimit.findFirst({
      where: { walletId: wallet.id, salePointId: input.salePointId },
    })
    if (input.amountKurus === null) {
      if (existing) await tx.spendingLimit.delete({ where: { id: existing.id } })
      return
    }
    const dailyAmount = fromKurus(input.amountKurus)
    if (existing) {
      await tx.spendingLimit.update({ where: { id: existing.id }, data: { dailyAmount, ...setBy } })
    } else {
      await tx.spendingLimit.create({
        data: { walletId: wallet.id, salePointId: input.salePointId, dailyAmount, ...setBy },
      })
    }
  }, TX_OPTIONS)
}

// ── Okuma ve mutabakat ──────────────────────────────────────────────────────

async function currentBalance(walletId: string): Promise<number> {
  const w = await prisma.wallet.findUnique({ where: { id: walletId }, select: { balance: true } })
  return w ? toKurus(w.balance) : 0
}

/**
 * Gece mutabakatı: özet bakiyesi defter toplamına eşit olmayan cüzdanlar.
 * Boş liste beklenir; dolu gelirse bir yerde defter dışı yazım vardır.
 */
export async function findLedgerMismatches(): Promise<
  { walletId: string; balanceKurus: number; ledgerKurus: number; lastEntryBalanceKurus: number | null }[]
> {
  const rows = await prisma.$queryRaw<
    { walletId: string; balance: Prisma.Decimal; ledger: Prisma.Decimal; lastBalance: Prisma.Decimal | null }[]
  >`
    SELECT w."id" AS "walletId", w."balance" AS "balance",
           COALESCE(SUM(e."amount"), 0)::numeric(14,2) AS "ledger",
           (SELECT le."balanceAfter" FROM "wallet_entries" le
             WHERE le."walletId" = w."id" ORDER BY le."createdAt" DESC, le."id" DESC LIMIT 1) AS "lastBalance"
    FROM "wallets" w
    LEFT JOIN "wallet_entries" e ON e."walletId" = w."id"
    GROUP BY w."id", w."balance"
    HAVING w."balance" <> COALESCE(SUM(e."amount"), 0)`
  return rows.map((r) => ({
    walletId: r.walletId,
    balanceKurus: toKurus(r.balance),
    ledgerKurus: toKurus(r.ledger),
    lastEntryBalanceKurus: r.lastBalance === null ? null : toKurus(r.lastBalance),
  }))
}
