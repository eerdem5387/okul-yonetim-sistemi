/**
 * Mobil uygulama sürüm kontrolü. Uygulama açılışta ve öne geldiğinde /api/mobile/version'ı sorar:
 * - minVersion altındaki sürüm kullanılamaz, güncelleme ekranı kapatılamaz (zorunlu güncelleme)
 * - latestVersion altındaki sürümde oturum başına bir kez "yeni sürüm var" hatırlatması
 */
export const MOBILE_VERSION_KEY = "mobile.version"

export type PlatformVersion = {
  /** Bu sürümün altı kullanılamaz ("" = zorunluluk yok) */
  minVersion: string
  /** Mağazadaki en yeni sürüm ("" = hatırlatma yok) */
  latestVersion: string
  /** Güncelleme bağlantısı (App Store sayfası ya da APK adresi) */
  url: string
}

export type MobileVersionSettings = {
  ios: PlatformVersion
  android: PlatformVersion
  /** Güncelleme ekranında gösterilecek ek açıklama (boş olabilir) */
  message: string
}

export const MOBILE_VERSION_DEFAULTS: MobileVersionSettings = {
  ios: { minVersion: "", latestVersion: "", url: "https://apps.apple.com/app/id6828342117" },
  android: { minVersion: "", latestVersion: "", url: "" },
  message: "",
}

const VERSION_RE = /^\d+(\.\d+){0,3}$/

export function isValidVersion(v: string): boolean {
  return v === "" || VERSION_RE.test(v)
}

/** a < b → negatif; sayısal parça parça (1.0.10 > 1.0.9) */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0)
  const pb = b.split(".").map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

export type UpdateState = "ok" | "recommended" | "required"

export function updateState(current: string, p: PlatformVersion): UpdateState {
  if (!current || !VERSION_RE.test(current)) return "ok"
  if (p.minVersion && compareVersions(current, p.minVersion) < 0) return "required"
  if (p.latestVersion && compareVersions(current, p.latestVersion) < 0) return "recommended"
  return "ok"
}

function cleanPlatform(input: unknown, fallback: PlatformVersion): PlatformVersion {
  const o = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof PlatformVersion, unknown>>
  const str = (v: unknown, d: string) => (typeof v === "string" ? v.trim() : d)
  const minVersion = str(o.minVersion, fallback.minVersion)
  const latestVersion = str(o.latestVersion, fallback.latestVersion)
  const url = str(o.url, fallback.url)
  return {
    minVersion: isValidVersion(minVersion) ? minVersion : fallback.minVersion,
    latestVersion: isValidVersion(latestVersion) ? latestVersion : fallback.latestVersion,
    url: url === "" || /^https?:\/\//i.test(url) ? url.slice(0, 500) : fallback.url,
  }
}

export function mergeMobileVersion(saved: unknown): MobileVersionSettings {
  const s = (saved && typeof saved === "object" ? saved : {}) as Partial<MobileVersionSettings>
  return {
    ios: cleanPlatform(s.ios, MOBILE_VERSION_DEFAULTS.ios),
    android: cleanPlatform(s.android, MOBILE_VERSION_DEFAULTS.android),
    message: typeof s.message === "string" ? s.message.trim().slice(0, 500) : "",
  }
}
