/**
 * Ziraat Bankası sanal POS — Asseco (EST / Nestpay) altyapısı, "3D Pay Hosting" modeli.
 *
 * Veli kart bilgisini bankanın ödeme sayfasına girer; kart bilgisi bu sisteme hiç gelmez.
 * Bu dosya saftır (ağ ve veritabanı yok): form alanları, ver3 imzası, dönüşün doğrulanması,
 * iade/iptal/durum sorgusu XML'i ve yanıtın okunması.
 *
 * DİKKAT: Alan adları ve kurallar açık kaynak entegrasyonlardan (mewebstudio/pos AssecoPos) ve
 * Asseco'nun ver3 kurallarından alındı. Canlıya almadan önce bankanın verdiği entegrasyon belgesi ve
 * test ortamıyla doğrulanmalıdır.
 */
import { createHash, randomBytes, timingSafeEqual } from "crypto"

export const TRY_CURRENCY = "949"

/** İmzaya girmeyen alanlar (küçük harfle karşılaştırılır) */
const HASH_EXCLUDED = new Set(["hash", "encoding", "nationalidno"])

/** PHP strnatcasecmp: büyük/küçük harf duyarsız, rakam dizileri sayı olarak karşılaştırılır */
export function natCaseCompare(a: string, b: string): number {
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  let i = 0
  let j = 0
  while (i < x.length && j < y.length) {
    const cx = x[i]
    const cy = y[j]
    if (/\d/.test(cx) && /\d/.test(cy)) {
      let ei = i
      while (ei < x.length && /\d/.test(x[ei])) ei++
      let ej = j
      while (ej < y.length && /\d/.test(y[ej])) ej++
      const nx = x.slice(i, ei).replace(/^0+/, "") || "0"
      const ny = y.slice(j, ej).replace(/^0+/, "") || "0"
      if (nx.length !== ny.length) return nx.length - ny.length
      if (nx !== ny) return nx < ny ? -1 : 1
      i = ei
      j = ej
      continue
    }
    if (cx !== cy) return cx.charCodeAt(0) - cy.charCodeAt(0)
    i++
    j++
  }
  return x.length - i - (y.length - j)
}

function escapeValue(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/\|/g, "\\|")
}

/**
 * ver3 imzası: alanlar ada göre (büyük/küçük harf duyarsız, doğal sıra) dizilir, değerler "|" ile
 * birleştirilir (değerdeki "\" ve "|" kaçırılır), sona mağaza anahtarı eklenir; SHA-512, base64.
 */
export function hashV3(params: Record<string, string>, storeKey: string): string {
  const keys = Object.keys(params)
    .filter((k) => !HASH_EXCLUDED.has(k.toLowerCase()))
    .sort(natCaseCompare)
  const plain = [...keys.map((k) => escapeValue(params[k] ?? "")), escapeValue(storeKey)].join("|")
  return createHash("sha512").update(plain, "utf8").digest("base64")
}

/** Kuruş → bankanın beklediği tutar: "1250.00" */
export function formatAmount(kurus: number): string {
  if (!Number.isSafeInteger(kurus) || kurus <= 0) throw new RangeError("Tutar geçersiz")
  return `${Math.floor(kurus / 100)}.${String(kurus % 100).padStart(2, "0")}`
}

/** "1250.00" / "1250,5" / "1250" → kuruş; okunamazsa null */
export function parseAmount(raw: string | undefined | null): number | null {
  const t = (raw ?? "").trim().replace(",", ".")
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const [lira, frac = ""] = t.split(".")
  return Number(lira) * 100 + Number(frac.padEnd(2, "0"))
}

/** Bankaya gönderilen sipariş numarası: harf+rakam, tahmin edilemez (ödeme sayfası adresinde de kullanılır) */
export function generateOrderId(now = new Date()): string {
  const stamp = now.toISOString().slice(2, 10).replace(/-/g, "")
  return `LV${stamp}${randomBytes(12).toString("hex").toUpperCase()}`
}

export type PaymentFormInput = {
  gatewayUrl: string
  clientId: string
  storeKey: string
  orderId: string
  amountKurus: number
  okUrl: string
  failUrl: string
  /** Banka sonucu ayrıca sunucudan sunucuya da bildirsin (bankanın desteğine bağlı) */
  callbackUrl?: string | null
  lang?: "tr" | "en"
  rnd?: string
}

/** Tarayıcının bankaya otomatik gönderdiği form */
export function buildPaymentForm(input: PaymentFormInput): { action: string; fields: Record<string, string> } {
  const fields: Record<string, string> = {
    clientid: input.clientId,
    storetype: "3d_pay_hosting",
    hashAlgorithm: "ver3",
    TranType: "Auth",
    amount: formatAmount(input.amountKurus),
    currency: TRY_CURRENCY,
    oid: input.orderId,
    okUrl: input.okUrl,
    failUrl: input.failUrl,
    lang: input.lang ?? "tr",
    rnd: input.rnd ?? randomBytes(10).toString("hex"),
    Instalment: "",
  }
  if (input.callbackUrl) fields.callbackUrl = input.callbackUrl
  fields.hash = hashV3(fields, input.storeKey)
  return { action: input.gatewayUrl, fields }
}

/** Bankanın döndürdüğü alanların imzası doğru mu (HASH alanı) */
export function verifyResponseHash(params: Record<string, string>, storeKey: string): boolean {
  const given = params.HASH ?? params.hash ?? ""
  if (!given) return false
  const expected = hashV3(params, storeKey)
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export type PaymentResult = {
  orderId: string
  approved: boolean
  amountKurus: number | null
  currency: string | null
  clientId: string | null
  authCode: string | null
  transId: string | null
  hostRefNum: string | null
  procReturnCode: string | null
  mdStatus: string | null
  errorMessage: string | null
  maskedCard: string | null
}

/**
 * Bankanın sonucunu okur. Para çekildi sayılması için "Response=Approved" ve "ProcReturnCode=00" gerekir.
 * mdStatus (3D doğrulama düzeyi) kayda geçer ama tek başına karar vermez: banka parayı çektiyse
 * yükleme yapılmalıdır, çekmediyse yapılmamalıdır.
 */
export function readPaymentResult(params: Record<string, string>): PaymentResult {
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = params[k]
      if (typeof v === "string" && v.trim()) return v.trim()
    }
    return null
  }
  const response = pick("Response")
  const procReturnCode = pick("ProcReturnCode")
  return {
    orderId: pick("oid", "OrderId", "ReturnOid") ?? "",
    approved: response === "Approved" && procReturnCode === "00",
    amountKurus: parseAmount(pick("amount")),
    currency: pick("currency"),
    clientId: pick("clientid"),
    authCode: pick("AuthCode"),
    transId: pick("TransId"),
    hostRefNum: pick("HostRefNum"),
    procReturnCode,
    mdStatus: pick("mdStatus"),
    errorMessage: pick("ErrMsg", "mdErrorMsg"),
    maskedCard: pick("maskedCreditCard", "MaskedPan"),
  }
}

/** Kayda geçen alanlar: kart numarasının tamamı ve imza saklanmaz */
const STORED_FIELDS = [
  "oid",
  "Response",
  "ProcReturnCode",
  "mdStatus",
  "AuthCode",
  "TransId",
  "HostRefNum",
  "ErrMsg",
  "mdErrorMsg",
  "maskedCreditCard",
  "amount",
  "currency",
  "EXTRA.TRXDATE",
  "EXTRA.CARDBRAND",
  "EXTRA.CARDISSUER",
]

export function storableResponse(params: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of STORED_FIELDS) if (typeof params[k] === "string") out[k] = params[k].slice(0, 200)
  return out
}

// ── İade / iptal / durum sorgusu (XML API) ──────────────────────────────────

function xmlEscape(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;")
}

export type ApiAuth = { name: string; password: string; clientId: string }

function cc5(auth: ApiAuth, body: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?><CC5Request>` +
    `<Name>${xmlEscape(auth.name)}</Name><Password>${xmlEscape(auth.password)}</Password>` +
    `<ClientId>${xmlEscape(auth.clientId)}</ClientId>${body}</CC5Request>`
  )
}

/** Aynı gün, gün sonu öncesi: işlemi iptal (kart ekstresine hiç yansımaz) */
export function voidXml(auth: ApiAuth, orderId: string): string {
  return cc5(auth, `<Type>Void</Type><OrderId>${xmlEscape(orderId)}</OrderId>`)
}

/** Gün sonu sonrası: iade (karta geri ödeme) */
export function refundXml(auth: ApiAuth, orderId: string, amountKurus: number): string {
  return cc5(
    auth,
    `<Type>Credit</Type><OrderId>${xmlEscape(orderId)}</OrderId><Total>${formatAmount(amountKurus)}</Total><Currency>${TRY_CURRENCY}</Currency>`
  )
}

export function statusXml(auth: ApiAuth, orderId: string): string {
  return cc5(auth, `<OrderId>${xmlEscape(orderId)}</OrderId><Extra><ORDERSTATUS>QUERY</ORDERSTATUS></Extra>`)
}

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))
  return m ? m[1].trim() : null
}

export type ApiResult = {
  approved: boolean
  response: string | null
  procReturnCode: string | null
  errorMessage: string | null
  transId: string | null
  /** Durum sorgusunda: C=tahsil edildi, A=provizyon, V=iptal, D=reddedildi, ERR=hata (bankaya göre değişebilir) */
  transStat: string | null
  extra: Record<string, string>
}

export function readApiResponse(xml: string): ApiResult {
  const extraXml = tag(xml, "Extra") ?? ""
  const extra: Record<string, string> = {}
  for (const m of extraXml.matchAll(/<([A-Za-z0-9_]+)>([^<]*)<\/\1>/g)) extra[m[1]] = m[2].trim()
  const response = tag(xml, "Response")
  const procReturnCode = tag(xml, "ProcReturnCode")
  return {
    approved: response === "Approved" && procReturnCode === "00",
    response,
    procReturnCode,
    errorMessage: tag(xml, "ErrMsg"),
    transId: tag(xml, "TransId"),
    transStat: extra.TRANS_STAT ?? null,
    extra,
  }
}

/** Durum sorgusu: ödeme bankada tahsil edilmiş mi */
export function isCapturedStatus(r: ApiResult): boolean {
  return r.procReturnCode === "00" && (r.transStat === "C" || r.transStat === "S")
}

/** Ödeme sayfası: tarayıcı açılınca form kendiliğinden bankaya gider */
export function autoSubmitHtml(form: { action: string; fields: Record<string, string> }): string {
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  const inputs = Object.entries(form.fields)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("")
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ödeme sayfasına yönlendiriliyor</title>
<style>body{font-family:-apple-system,Segoe UI,Arial,sans-serif;display:grid;place-items:center;min-height:90vh;color:#0f172a;text-align:center;padding:20px}</style></head>
<body><form id="f" method="post" action="${esc(form.action)}">${inputs}
<p>Ziraat Bankası ödeme sayfasına yönlendiriliyorsunuz…</p><noscript><button type="submit">Devam et</button></noscript></form>
<script>document.getElementById("f").submit()</script></body></html>`
}
