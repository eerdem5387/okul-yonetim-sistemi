/**
 * Veli uygulamasından kartla bakiye yükleme akışı.
 *
 *  1. Veli tutarı seçer → startVposTopUp: bekleyen (PENDING) bir yükleme ve tekil sipariş numarası açılır.
 *  2. Uygulama /api/vpos/pay/<sipariş> adresini sistem tarayıcısında açar; sayfa formu bankaya gönderir.
 *  3. Veli bankanın sayfasında kart ve 3D şifresini girer; banka sonucu /api/vpos/return'e gönderir.
 *  4. handleBankReturn: imza, mağaza, para birimi, tutar ve sipariş numarası doğrulanır; onaylıysa bakiye yüklenir.
 *  5. Dönüş hiç gelmezse (tarayıcı kapandı) reconcilePending bankaya durum sorar.
 */
import type { Prisma, TopUp } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { istanbulDay } from "../day"
import { WalletError } from "../errors"
import { formatTL, fromKurus, toKurus } from "../money"
import { notifyTopUp } from "../notify"
import {
  completeVposTopUp,
  failVposTopUp,
  getOrCreateWallet,
  reverseVposTopUp,
  type WalletActor,
} from "../service"
import { getWalletSettings } from "../settings"
import {
  buildPaymentForm,
  generateOrderId,
  isCapturedStatus,
  readApiResponse,
  readPaymentResult,
  refundXml,
  statusXml,
  storableResponse,
  verifyResponseHash,
  voidXml,
  TRY_CURRENCY,
  type ApiResult,
} from "./asseco"
import { vposApiAuth, vposConfig, type VposConfig } from "./config"

/** Ödeme sayfası bu süre içinde açılmalı; sonra bağlantı geçersizdir */
export const PAY_LINK_TTL_MS = 30 * 60 * 1000
/** Dönüşü gelmeyen ödeme bu süreden sonra bankaya sorulur */
export const PENDING_QUERY_AFTER_MS = 5 * 60 * 1000
/** Banka sorgusu yapılamıyorsa (API bilgisi yok) bu süreden sonra başarısız sayılır */
export const PENDING_GIVE_UP_MS = 24 * 60 * 60 * 1000
const MAX_OPEN_PER_PARENT = 5
const RETURN_URL_PATTERN = /^(okulyonetim|exp|exps):\/\/[^\s"'<>]{0,300}$/

function requireConfig(): VposConfig {
  const c = vposConfig()
  if (!c) throw new WalletError("VPOS_NOT_CONFIGURED", "Kartla yükleme henüz kullanıma açılmadı.")
  return c
}

export async function vposLimits() {
  const s = await getWalletSettings()
  return { enabled: !!vposConfig(), minKurus: s.vposMinKurus, maxKurus: s.vposMaxKurus, quickKurus: s.vposQuickKurus }
}

type StoredMeta = { returnUrl?: string | null; bank?: Record<string, string>; checks?: string[] }

function metaOf(topUp: Pick<TopUp, "vposResponse">): StoredMeta {
  const v = topUp.vposResponse
  return v && typeof v === "object" && !Array.isArray(v) ? (v as StoredMeta) : {}
}

export async function startVposTopUp(input: {
  parentId: string
  studentId: string
  amountKurus: number
  idempotencyKey: string
  /** Ödeme bitince tarayıcının döneceği uygulama adresi (okulyonetim://…) */
  returnUrl: string | null
}) {
  const config = requireConfig()
  const limits = await vposLimits()
  if (!Number.isSafeInteger(input.amountKurus) || input.amountKurus <= 0) {
    throw new WalletError("INVALID_AMOUNT", "Tutar geçersiz.")
  }
  if (input.amountKurus < limits.minKurus) {
    throw new WalletError("AMOUNT_TOO_SMALL", `Kartla en az ${formatTL(limits.minKurus)} yüklenebilir.`)
  }
  if (input.amountKurus > limits.maxKurus) {
    throw new WalletError("AMOUNT_TOO_LARGE", `Kartla tek seferde en fazla ${formatTL(limits.maxKurus)} yüklenebilir.`)
  }
  const key = input.idempotencyKey?.trim()
  if (!key || key.length > 120) throw new WalletError("INVALID_KEY", "İşlem anahtarı geçersiz.")
  const returnUrl = input.returnUrl && RETURN_URL_PATTERN.test(input.returnUrl) ? input.returnUrl : null

  const replay = await prisma.topUp.findUnique({ where: { idempotencyKey: `vpos:${key}` } })
  if (replay) {
    if (replay.status !== "PENDING") throw new WalletError("INVALID_STATUS", "Bu ödeme zaten sonuçlanmış.")
    return { topUpId: replay.id, orderId: replay.vposOrderId!, payUrl: `${config.appUrl}/api/vpos/pay/${replay.vposOrderId}` }
  }

  const wallet = await getOrCreateWallet(input.studentId)
  if (wallet.status !== "ACTIVE") {
    throw new WalletError("WALLET_INACTIVE", "Öğrencinin cüzdanı kapalı; yükleme için öğrenci işlerine başvurun.")
  }
  const open = await prisma.topUp.count({
    where: { parentId: input.parentId, channel: "VPOS", status: "PENDING", createdAt: { gte: new Date(Date.now() - PAY_LINK_TTL_MS) } },
  })
  if (open >= MAX_OPEN_PER_PARENT) {
    throw new WalletError("TOO_MANY_PENDING", "Tamamlanmamış çok sayıda ödeme var. Birkaç dakika sonra tekrar deneyin.")
  }
  const orderId = generateOrderId()
  const topUp = await prisma.topUp.create({
    data: {
      walletId: wallet.id,
      channel: "VPOS",
      amount: fromKurus(input.amountKurus),
      status: "PENDING",
      vposOrderId: orderId,
      parentId: input.parentId,
      idempotencyKey: `vpos:${key}`,
      vposResponse: { returnUrl } satisfies StoredMeta,
    },
  })
  return { topUpId: topUp.id, orderId, payUrl: `${config.appUrl}/api/vpos/pay/${orderId}` }
}

/** Ödeme sayfası: bankaya gidecek formu üretir. Süresi dolmuş ya da sonuçlanmış siparişte null. */
export async function paymentFormFor(orderId: string) {
  const config = requireConfig()
  const topUp = await prisma.topUp.findUnique({ where: { vposOrderId: orderId } })
  if (!topUp || topUp.channel !== "VPOS" || topUp.status !== "PENDING") return null
  if (Date.now() - topUp.createdAt.getTime() > PAY_LINK_TTL_MS) return null
  const returnPath = `${config.appUrl}/api/vpos/return`
  return buildPaymentForm({
    gatewayUrl: config.gatewayUrl,
    clientId: config.clientId,
    storeKey: config.storeKey,
    orderId,
    amountKurus: toKurus(topUp.amount),
    okUrl: returnPath,
    failUrl: returnPath,
  })
}

export type ReturnOutcome = {
  status: "completed" | "failed" | "invalid" | "unknown"
  message: string
  orderId: string | null
  amountKurus: number | null
  returnUrl: string | null
}

/**
 * Bankanın tarayıcı üzerinden gönderdiği sonuç. İmza tutmazsa hiçbir şey değişmez (sahte istek olabilir);
 * gerçek sonuç durum sorgusuyla alınır.
 */
export async function handleBankReturn(params: Record<string, string>): Promise<ReturnOutcome> {
  const config = requireConfig()
  const result = readPaymentResult(params)
  const topUp = result.orderId ? await prisma.topUp.findUnique({ where: { vposOrderId: result.orderId } }) : null
  const meta = topUp ? metaOf(topUp) : {}
  const base = { orderId: result.orderId || null, amountKurus: topUp ? toKurus(topUp.amount) : null, returnUrl: meta.returnUrl ?? null }

  if (!verifyResponseHash(params, config.storeKey)) {
    console.warn("[vpos] imzası tutmayan dönüş", { orderId: result.orderId })
    if (topUp?.status === "PENDING") {
      // Sonuç doğrulanamadı: bankaya doğrudan sorulur
      const settled = await settleByQuery(topUp).catch(() => null)
      if (settled) return { ...base, ...settled }
    }
    return { ...base, status: "invalid", message: "Ödeme sonucu doğrulanamadı. Bakiye birkaç dakika içinde güncellenmezse okula başvurun." }
  }
  if (!topUp || topUp.channel !== "VPOS") {
    console.error("[vpos] bilinmeyen sipariş", { orderId: result.orderId })
    return { ...base, status: "unknown", message: "Sipariş bulunamadı. Kartınızdan para çekildiyse okula başvurun." }
  }

  const checks: string[] = []
  if (result.clientId && result.clientId !== config.clientId) checks.push("mağaza numarası farklı")
  if (result.currency && result.currency !== TRY_CURRENCY) checks.push("para birimi farklı")
  if (result.amountKurus !== null && result.amountKurus !== toKurus(topUp.amount)) checks.push("tutar farklı")
  const stored = { ...meta, bank: storableResponse(params), checks } as Prisma.InputJsonValue

  if (checks.length) {
    // Banka onaylamış olsa bile tutarlar uyuşmuyorsa otomatik yüklenmez; öğrenci işleri inceler
    console.error("[vpos] dönüş kontrolleri tutmadı", { orderId: result.orderId, checks })
    await prisma.topUp.update({ where: { id: topUp.id }, data: { vposResponse: stored } })
    return { ...base, status: "invalid", message: "Ödeme bilgileri uyuşmadı. Okul inceleyip size dönecek." }
  }

  if (result.approved) {
    const r = await completeVposTopUp({ topUpId: topUp.id, authCode: result.authCode, response: stored })
    if (!r.duplicate) notifyTopUp(r.topUp, r.balanceKurus)
    return { ...base, status: "completed", message: `${formatTL(toKurus(topUp.amount))} bakiyeye yüklendi.` }
  }
  await failVposTopUp({ topUpId: topUp.id, response: stored })
  return {
    ...base,
    status: "failed",
    message: result.errorMessage ? `Ödeme tamamlanmadı: ${result.errorMessage}` : "Ödeme tamamlanmadı. Kartınızdan para çekilmedi.",
  }
}

async function callApi(config: VposConfig, xml: string): Promise<ApiResult> {
  const res = await fetch(config.apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ DATA: xml }).toString(),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new WalletError("VPOS_BANK_ERROR", `Banka yanıt vermedi (${res.status}).`)
  return readApiResponse(await res.text())
}

/** Bekleyen tek bir ödemeyi bankaya sorup sonuçlandırır. Sorgu yapılamazsa null. */
async function settleByQuery(topUp: TopUp): Promise<Pick<ReturnOutcome, "status" | "message"> | null> {
  const config = requireConfig()
  const auth = vposApiAuth(config)
  if (!auth || !topUp.vposOrderId) return null
  const r = await callApi(config, statusXml(auth, topUp.vposOrderId))
  const stored = { ...metaOf(topUp), status: { transStat: r.transStat, proc: r.procReturnCode, extra: r.extra } } as Prisma.InputJsonValue
  if (isCapturedStatus(r)) {
    const done = await completeVposTopUp({ topUpId: topUp.id, authCode: r.extra.AUTH_CODE ?? null, response: stored })
    if (!done.duplicate) notifyTopUp(done.topUp, done.balanceKurus)
    return { status: "completed", message: `${formatTL(toKurus(topUp.amount))} bakiyeye yüklendi.` }
  }
  // Banka siparişi tanımıyorsa ya da reddettiyse ve sayfa süresi de dolduysa kapatılır
  if (Date.now() - topUp.createdAt.getTime() > PAY_LINK_TTL_MS) {
    await failVposTopUp({ topUpId: topUp.id, response: stored })
    return { status: "failed", message: "Ödeme tamamlanmadı." }
  }
  return null
}

/** Veli uygulaması dönüşte sonucu sorar; dönüş hiç gelmediyse bankaya sorulur */
export async function vposStatusFor(orderId: string, studentIds: Set<string>) {
  let topUp = await prisma.topUp.findUnique({ where: { vposOrderId: orderId }, include: { wallet: { select: { studentId: true } } } })
  if (!topUp || !studentIds.has(topUp.wallet.studentId)) return null
  if (topUp.status === "PENDING" && Date.now() - topUp.createdAt.getTime() > 60_000 && vposConfig()) {
    await settleByQuery(topUp).catch((e) => console.error("[vpos] durum sorgusu", e))
    topUp = (await prisma.topUp.findUnique({ where: { id: topUp.id }, include: { wallet: { select: { studentId: true } } } }))!
  }
  return { orderId, status: topUp.status, amountKurus: toKurus(topUp.amount) }
}

/** Zamanlanmış görev ve panel düğmesi: dönüşü gelmemiş ödemeleri bankaya sorar */
export async function reconcilePending(now = new Date()) {
  const config = vposConfig()
  if (!config) return { checked: 0, completed: 0, failed: 0 }
  const rows = await prisma.topUp.findMany({
    where: {
      channel: "VPOS",
      status: "PENDING",
      createdAt: { lt: new Date(now.getTime() - PENDING_QUERY_AFTER_MS), gte: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000) },
    },
    take: 100,
    orderBy: { createdAt: "asc" },
  })
  let completed = 0
  let failed = 0
  for (const t of rows) {
    try {
      const r = await settleByQuery(t)
      if (r?.status === "completed") completed++
      else if (r?.status === "failed") failed++
      else if (!vposApiAuth(config) && now.getTime() - t.createdAt.getTime() > PENDING_GIVE_UP_MS) {
        // Sorgu yapılamıyor: bir gün sonra kapatılır; banka raporunda çıkarsa mutabakat ekranında görünür
        if (await failVposTopUp({ topUpId: t.id, response: { ...metaOf(t), timeout: true } as Prisma.InputJsonValue })) failed++
      }
    } catch (e) {
      console.error("[vpos] bekleyen ödeme sorgulanamadı", t.vposOrderId, e)
    }
  }
  return { checked: rows.length, completed, failed }
}

/**
 * Öğrenci işleri: kartla yapılmış yüklemeyi bankadan iade eder. Aynı gün iptal (Void) denenir,
 * banka kabul etmezse (gün sonu geçmiş) iade (Credit) yapılır. Banka onaylarsa defterde ters kayıt yazılır.
 */
export async function refundVposTopUp(input: { topUpId: string; reason: string; actor: WalletActor; now?: Date }) {
  const config = requireConfig()
  const auth = vposApiAuth(config)
  if (!auth) throw new WalletError("VPOS_NOT_CONFIGURED", "Banka API bilgileri tanımlı değil; iade bankanın panelinden yapılmalı.")
  const reason = input.reason?.trim()
  if (!reason) throw new WalletError("REASON_REQUIRED", "İade gerekçesi zorunlu.")
  const topUp = await prisma.topUp.findUnique({ where: { id: input.topUpId }, include: { wallet: { select: { balance: true } } } })
  if (!topUp || topUp.channel !== "VPOS") throw new WalletError("TOPUP_NOT_FOUND", "Kartla yapılmış yükleme bulunamadı.")
  if (topUp.status !== "COMPLETED") throw new WalletError("INVALID_STATUS", "Yalnızca tamamlanmış yükleme iade edilebilir.")
  const amountKurus = toKurus(topUp.amount)
  if (toKurus(topUp.wallet.balance) < amountKurus) {
    throw new WalletError("INSUFFICIENT_BALANCE", "Bakiye bu yüklemeden az; harcanmış tutar iade edilemez. Kısmi iade için düzeltme kullanın.")
  }
  const now = input.now ?? new Date()
  const sameDay = istanbulDay(topUp.approvedAt ?? topUp.createdAt).key === istanbulDay(now).key
  let kind: "void" | "refund" = "refund"
  let r: ApiResult | null = null
  if (sameDay) {
    r = await callApi(config, voidXml(auth, topUp.vposOrderId!))
    if (r.approved) kind = "void"
  }
  if (!r?.approved) {
    r = await callApi(config, refundXml(auth, topUp.vposOrderId!, amountKurus))
    kind = "refund"
  }
  if (!r.approved) {
    throw new WalletError("VPOS_BANK_ERROR", `Banka iadeyi kabul etmedi: ${r.errorMessage ?? r.procReturnCode ?? "bilinmeyen hata"}`)
  }
  return reverseVposTopUp({
    topUpId: topUp.id,
    reason: `${kind === "void" ? "Kart işlemi iptal edildi" : "Karta iade edildi"}: ${reason}`,
    bankResponse: { kind, transId: r.transId, proc: r.procReturnCode, at: now.toISOString() },
    actor: input.actor,
  })
}
