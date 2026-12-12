/**
 * Netgsm REST v2 gönderimi.
 * Belge: https://www.netgsm.com.tr/dokuman/ — hesap açıldığında başlık (msgheader) ve IYS ayarı
 * Netgsm panelinden kontrol edilmeli. Yanıt kodu "00" başarılıdır.
 */
export type SmsSendResult = { ok: true; ref: string | null } | { ok: false; error: string }

export type NetgsmConfig = { usercode: string; password: string; header: string }

export function netgsmConfigFromEnv(): NetgsmConfig | null {
  const usercode = process.env.NETGSM_USERCODE?.trim()
  const password = process.env.NETGSM_PASSWORD?.trim()
  const header = process.env.NETGSM_HEADER?.trim()
  return usercode && password && header ? { usercode, password, header } : null
}

const ERRORS: Record<string, string> = {
  "20": "Mesaj metni hatalı ya da çok uzun",
  "30": "Geçersiz kullanıcı adı/şifre ya da API erişim izni yok",
  "40": "Mesaj başlığı (gönderici adı) sistemde tanımlı değil",
  "50": "IYS kontrollü gönderim hatası",
  "70": "Hatalı sorgu",
  "80": "Gönderim sınırı aşıldı",
  "85": "Mükerrer gönderim sınırı aşıldı",
}

export async function sendViaNetgsm(cfg: NetgsmConfig, phone: string, message: string): Promise<SmsSendResult> {
  try {
    const res = await fetch("https://api.netgsm.com.tr/sms/rest/v2/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${cfg.usercode}:${cfg.password}`).toString("base64")}`,
      },
      body: JSON.stringify({
        msgheader: cfg.header,
        encoding: "TR",
        iysfilter: "0", // bilgilendirme amaçlı (ticari değil)
        messages: [{ msg: message, no: phone }],
      }),
      signal: AbortSignal.timeout(15_000),
    })
    const data = (await res.json().catch(() => ({}))) as { code?: string; jobid?: string; description?: string }
    if (res.ok && data.code === "00") return { ok: true, ref: data.jobid ?? null }
    const code = data.code ?? String(res.status)
    return { ok: false, error: ERRORS[code] ?? `Netgsm hatası (${code})${data.description ? `: ${data.description}` : ""}` }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Bağlantı hatası" }
  }
}
