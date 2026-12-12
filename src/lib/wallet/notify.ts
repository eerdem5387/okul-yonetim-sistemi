/**
 * Veli bildirimleri: yükleme yapıldı, her harcama (isteğe bağlı), bakiye velinin seçtiği tutarın altına düştü.
 * Bildirimler yanıt döndükten sonra gönderilir; gönderilemezse işlem etkilenmez.
 */
import { after } from "next/server"
import { prisma } from "@/lib/prisma"
import { sendExpoPush, type ExpoPushMessage } from "@/lib/notifications/expo-push"
import { toKurus } from "./money"
import { DEFAULT_PARENT_PREFS, walletMessage, type ParentPrefs, type WalletEvent } from "./notify-rules"

export const WALLET_PUSH_CHANNEL = "wallet"

/** Öğrenciye bağlı aktif veli hesapları (öğrenci TC'siyle açılan hesap + bağlantı satırları) */
async function parentIdsOfStudent(studentId: string): Promise<string[]> {
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { tcNumber: true } })
  const rows = await prisma.parent.findMany({
    where: {
      isActive: true,
      OR: [
        { students: { some: { studentId } } },
        ...(student?.tcNumber ? [{ studentTcNumber: student.tcNumber }] : []),
      ],
    },
    select: { id: true },
  })
  return rows.map((r) => r.id)
}

async function sendWalletEvent(event: WalletEvent) {
  const parentIds = await parentIdsOfStudent(event.studentId)
  if (!parentIds.length) return
  const [student, wallet, devices] = await Promise.all([
    prisma.student.findUnique({ where: { id: event.studentId }, select: { firstName: true } }),
    prisma.wallet.findUnique({ where: { studentId: event.studentId }, select: { id: true } }),
    prisma.parentPushDevice.findMany({ where: { parentId: { in: parentIds } }, select: { token: true, parentId: true } }),
  ])
  if (!devices.length) return
  const prefRows = wallet
    ? await prisma.walletParentPref.findMany({ where: { walletId: wallet.id, parentId: { in: parentIds } } })
    : []
  const prefsOf = (parentId: string): ParentPrefs => {
    const p = prefRows.find((r) => r.parentId === parentId)
    if (!p) return DEFAULT_PARENT_PREFS
    return {
      notifyTopUp: p.notifyTopUp,
      notifyEachSale: p.notifyEachSale,
      lowBalanceKurus: p.lowBalance === null ? null : toKurus(p.lowBalance),
    }
  }
  const name = student?.firstName ?? "Öğrenciniz"
  const messages: ExpoPushMessage[] = []
  const seen = new Set<string>()
  for (const d of devices) {
    if (seen.has(d.token)) continue
    seen.add(d.token)
    const msg = walletMessage(event, name, prefsOf(d.parentId))
    if (!msg) continue
    messages.push({
      to: d.token,
      title: msg.title,
      body: msg.body,
      sound: "default",
      channelId: WALLET_PUSH_CHANNEL,
      data: { type: "wallet", studentId: event.studentId },
    })
  }
  await sendExpoPush(messages)
}

function runLater(task: () => Promise<void>) {
  const safe = async () => {
    try {
      await task()
    } catch (error) {
      console.error("[wallet-notify] Bildirim gönderilemedi:", error)
    }
  }
  try {
    after(safe)
  } catch {
    void safe()
  }
}

/**
 * Satıştan sonra. balanceKurus satışın hemen ardından kalan bakiyedir (servisin döndürdüğü);
 * toplu gönderilen çevrimdışı satışlarda her satış kendi bakiyesiyle bildirilir.
 */
export function notifySale(sale: { walletId: string; salePointId: string; total: unknown }, balanceKurus: number) {
  runLater(async () => {
    const [wallet, salePoint] = await Promise.all([
      prisma.wallet.findUnique({ where: { id: sale.walletId }, select: { studentId: true } }),
      prisma.salePoint.findUnique({ where: { id: sale.salePointId }, select: { name: true } }),
    ])
    if (!wallet) return
    await sendWalletEvent({
      kind: "sale",
      studentId: wallet.studentId,
      amountKurus: toKurus(sale.total as never),
      balanceKurus,
      salePointName: salePoint?.name ?? null,
    })
  })
}

/** Yükleme bakiyeye geçtikten sonra (onay bekleyen yükleme bildirilmez) */
export function notifyTopUp(topUp: { walletId: string; status: string; amount: unknown }, balanceKurus: number) {
  if (topUp.status !== "COMPLETED") return
  runLater(async () => {
    const wallet = await prisma.wallet.findUnique({ where: { id: topUp.walletId }, select: { studentId: true } })
    if (!wallet) return
    await sendWalletEvent({ kind: "topup", studentId: wallet.studentId, amountKurus: toKurus(topUp.amount as never), balanceKurus })
  })
}
