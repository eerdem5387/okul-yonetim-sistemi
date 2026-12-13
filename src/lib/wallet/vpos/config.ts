/**
 * Ziraat sanal POS bilgileri ortam değişkenlerinden okunur (kodda ve veritabanında durmaz).
 *
 *  ZIRAAT_VPOS_CLIENT_ID      Mağaza (işyeri) numarası
 *  ZIRAAT_VPOS_STORE_KEY      3D mağaza anahtarı (imza için)
 *  ZIRAAT_VPOS_API_USER       API kullanıcısı (iade, iptal, durum sorgusu)
 *  ZIRAAT_VPOS_API_PASSWORD   API şifresi
 *  ZIRAAT_VPOS_ENV            "test" (varsayılan) ya da "production"
 *  ZIRAAT_VPOS_GATEWAY_URL    (isteğe bağlı) 3D ödeme sayfası adresi; banka farklı verirse
 *  ZIRAAT_VPOS_API_URL        (isteğe bağlı) XML API adresi
 *  APP_URL                    Bankanın geri döneceği adres (varsayılan https://yonetim.leventokullari.com)
 *
 * Mağaza numarası ve anahtar yoksa kartla yükleme kapalıdır; uygulamada düğme görünmez.
 */

const DEFAULTS = {
  test: {
    gateway: "https://entegrasyon.asseco-see.com.tr/fim/est3Dgate",
    api: "https://entegrasyon.asseco-see.com.tr/fim/api",
  },
  production: {
    gateway: "https://sanalpos2.ziraatbank.com.tr/fim/est3Dgate",
    api: "https://sanalpos2.ziraatbank.com.tr/fim/api",
  },
} as const

export type VposConfig = {
  env: "test" | "production"
  clientId: string
  storeKey: string
  apiUser: string | null
  apiPassword: string | null
  gatewayUrl: string
  apiUrl: string
  appUrl: string
}

export function vposConfig(): VposConfig | null {
  const clientId = process.env.ZIRAAT_VPOS_CLIENT_ID?.trim()
  const storeKey = process.env.ZIRAAT_VPOS_STORE_KEY?.trim()
  if (!clientId || !storeKey) return null
  const env = process.env.ZIRAAT_VPOS_ENV?.trim() === "production" ? "production" : "test"
  return {
    env,
    clientId,
    storeKey,
    apiUser: process.env.ZIRAAT_VPOS_API_USER?.trim() || null,
    apiPassword: process.env.ZIRAAT_VPOS_API_PASSWORD?.trim() || null,
    gatewayUrl: process.env.ZIRAAT_VPOS_GATEWAY_URL?.trim() || DEFAULTS[env].gateway,
    apiUrl: process.env.ZIRAAT_VPOS_API_URL?.trim() || DEFAULTS[env].api,
    appUrl: (process.env.APP_URL?.trim() || "https://yonetim.leventokullari.com").replace(/\/$/, ""),
  }
}

export function vposApiAuth(c: VposConfig) {
  if (!c.apiUser || !c.apiPassword) return null
  return { name: c.apiUser, password: c.apiPassword, clientId: c.clientId }
}
