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
}

export const DEFAULT_WALLET_SETTINGS: WalletSettings = {
  enabled: false,
  manualTopUpApprovalThreshold: 2000,
  manualTopUpMax: 50000,
  offlineDailyCap: 150,
}

export type WalletSettingsKurus = {
  approvalThresholdKurus: number
  manualTopUpMaxKurus: number
  offlineDailyCapKurus: number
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
  }
}

/** Ayarların ekranda gösterilen (TL) hali */
export async function getWalletSettingsRaw(): Promise<WalletSettings> {
  const s = await getAppSetting<WalletSettings>(WALLET_SETTINGS_KEY, DEFAULT_WALLET_SETTINGS)
  return { ...s, enabled: s.enabled === true }
}

export async function isWalletEnabled(): Promise<boolean> {
  return (await getWalletSettingsRaw()).enabled
}
