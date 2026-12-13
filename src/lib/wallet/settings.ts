import { getAppSetting } from "@/lib/settings/app-settings"
import { toKurus } from "./money"

export const WALLET_SETTINGS_KEY = "wallet"

/** Okul yönetiminin ayarlardan değiştirebileceği cüzdan kuralları (TL) */
export type WalletSettings = {
  /** Modül kullanıma açık mı. Kapalıyken para hareket ettiren işlemler reddedilir, menü gizlenir. */
  enabled: boolean
  /** Bu tutarın üstündeki elle yükleme ikinci bir yetkilinin onayına düşer */
  manualTopUpApprovalThreshold: number
  /** Tek elle yüklemede en fazla tutar (yanlış yazıma karşı) */
  manualTopUpMax: number
  /** Kasa internetsizken öğrenci başına günlük en fazla harcama */
  offlineDailyCap: number
  /** Veli uygulamasından kartla yükleme: en az / en çok (TL) */
  vposMin: number
  vposMax: number
  /** Uygulamadaki hızlı tutar düğmeleri (TL) */
  vposQuickAmounts: number[]
}

export const DEFAULT_WALLET_SETTINGS: WalletSettings = {
  enabled: false,
  manualTopUpApprovalThreshold: 2000,
  manualTopUpMax: 50000,
  offlineDailyCap: 150,
  vposMin: 50,
  vposMax: 5000,
  vposQuickAmounts: [100, 250, 500, 1000],
}

export type WalletSettingsKurus = {
  approvalThresholdKurus: number
  manualTopUpMaxKurus: number
  offlineDailyCapKurus: number
  vposMinKurus: number
  vposMaxKurus: number
  vposQuickKurus: number[]
}

export async function getWalletSettings(): Promise<WalletSettingsKurus> {
  const s = await getAppSetting<WalletSettings>(WALLET_SETTINGS_KEY, DEFAULT_WALLET_SETTINGS)
  const safe = (v: unknown, fallback: number) => {
    try {
      return toKurus(typeof v === "number" || typeof v === "string" ? v : fallback)
    } catch {
      return toKurus(fallback)
    }
  }
  return {
    approvalThresholdKurus: safe(s.manualTopUpApprovalThreshold, DEFAULT_WALLET_SETTINGS.manualTopUpApprovalThreshold),
    manualTopUpMaxKurus: safe(s.manualTopUpMax, DEFAULT_WALLET_SETTINGS.manualTopUpMax),
    offlineDailyCapKurus: safe(s.offlineDailyCap, DEFAULT_WALLET_SETTINGS.offlineDailyCap),
    vposMinKurus: safe(s.vposMin, DEFAULT_WALLET_SETTINGS.vposMin),
    vposMaxKurus: safe(s.vposMax, DEFAULT_WALLET_SETTINGS.vposMax),
    vposQuickKurus: (Array.isArray(s.vposQuickAmounts) ? s.vposQuickAmounts : DEFAULT_WALLET_SETTINGS.vposQuickAmounts)
      .map((v) => safe(v, 0))
      .filter((k) => k > 0)
      .slice(0, 6),
  }
}

/** Ayarların ekranda gösterilen (TL) hali */
export async function getWalletSettingsRaw(): Promise<WalletSettings> {
  const s = await getAppSetting<WalletSettings>(WALLET_SETTINGS_KEY, DEFAULT_WALLET_SETTINGS)
  return { ...DEFAULT_WALLET_SETTINGS, ...s, enabled: s.enabled === true }
}

export async function isWalletEnabled(): Promise<boolean> {
  return (await getWalletSettingsRaw()).enabled
}
