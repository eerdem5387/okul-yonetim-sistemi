/** Veli bildirim kuralları (saf: veritabanı ve ağ yok, test edilebilir) */
import { formatTL } from "./money"

export type ParentPrefs = { notifyTopUp: boolean; notifyEachSale: boolean; lowBalanceKurus: number | null }
export const DEFAULT_PARENT_PREFS: ParentPrefs = { notifyTopUp: true, notifyEachSale: false, lowBalanceKurus: null }

export type WalletEvent =
  | { kind: "topup"; studentId: string; amountKurus: number; balanceKurus: number }
  | { kind: "sale"; studentId: string; amountKurus: number; balanceKurus: number; salePointName: string | null }

/** Bakiye eşiğin üstündeyken (veya eşitken) bu işlemle altına mı indi */
export function crossedLowBalance(beforeKurus: number, afterKurus: number, thresholdKurus: number | null): boolean {
  return thresholdKurus !== null && beforeKurus >= thresholdKurus && afterKurus < thresholdKurus
}

/** Bir olay için tek veliye gidecek bildirim metni (yoksa null) */
export function walletMessage(event: WalletEvent, studentName: string, prefs: ParentPrefs): { title: string; body: string } | null {
  if (event.kind === "topup") {
    if (!prefs.notifyTopUp) return null
    return {
      title: "Bakiye yüklendi",
      body: `${studentName}: ${formatTL(event.amountKurus)} yüklendi. Güncel bakiye ${formatTL(event.balanceKurus)}.`,
    }
  }
  const before = event.balanceKurus + event.amountKurus
  const low = crossedLowBalance(before, event.balanceKurus, prefs.lowBalanceKurus)
  if (!prefs.notifyEachSale && !low) return null
  const where = event.salePointName ? `${event.salePointName}'da ` : ""
  if (low) {
    return {
      title: "Bakiye azaldı",
      body: `${studentName}: ${where}${formatTL(event.amountKurus)} harcandı. Kalan bakiye ${formatTL(event.balanceKurus)}, belirlediğiniz ${formatTL(prefs.lowBalanceKurus!)} sınırının altında.`,
    }
  }
  return {
    title: "Harcama",
    body: `${studentName}: ${where}${formatTL(event.amountKurus)} harcandı. Kalan bakiye ${formatTL(event.balanceKurus)}.`,
  }
}

