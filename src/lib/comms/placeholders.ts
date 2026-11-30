/**
 * Dinamik şablon alanları. Bağımsız (import'suz) dosyadır; mobilde birebir kopyası vardır:
 * mobil/src/features/comms/placeholders.ts
 *
 *  {{ALICI_AD_SOYAD}}  → otomatik alan, her alıcının kendi bilgisiyle dolar
 *  [Olay tarihi]       → gönderirken doldurulan alan, boş kalırsa gönderilemez
 */
export type FieldScope = "notice" | "class" | "request"
export type AutoKey =
  | "ALICI_AD_SOYAD" | "GOREV" | "BRANS" | "TARIH" | "GONDEREN_AD_SOYAD" | "GONDEREN_UNVAN"
  | "VELI_AD_SOYAD" | "OGRENCI_AD_SOYAD" | "SINIF"
export type AutoValues = Partial<Record<AutoKey, string>>
export type FillValues = Record<string, string>

export const AUTO_FIELDS: { key: AutoKey; label: string; scopes: FieldScope[] }[] = [
  { key: "ALICI_AD_SOYAD", label: "Alıcı adı soyadı", scopes: ["notice"] },
  { key: "GOREV", label: "Alıcının görevi", scopes: ["notice"] },
  { key: "BRANS", label: "Alıcının branşı", scopes: ["notice"] },
  { key: "VELI_AD_SOYAD", label: "Veli adı soyadı", scopes: ["class"] },
  { key: "OGRENCI_AD_SOYAD", label: "Öğrenci adı soyadı", scopes: ["class"] },
  { key: "SINIF", label: "Sınıf", scopes: ["class"] },
  { key: "TARIH", label: "Gönderim tarihi", scopes: ["notice", "class", "request"] },
  { key: "GONDEREN_AD_SOYAD", label: "Gönderen adı soyadı", scopes: ["notice", "class", "request"] },
  { key: "GONDEREN_UNVAN", label: "Gönderen unvanı", scopes: ["notice", "class", "request"] },
]

export const autoToken = (key: AutoKey) => `{{${key}}}`
export const RECIPIENT_NAME_TOKEN = autoToken("ALICI_AD_SOYAD")

export function scopeOfKind(kind: string): FieldScope {
  return kind === "SINIF_DUYURU" ? "class" : kind === "PERSONEL_TALEP" ? "request" : "notice"
}

export const autoFieldsFor = (scope: FieldScope) => AUTO_FIELDS.filter((f) => f.scopes.includes(scope))

// Eski yazımlar da desteklenir: {{AD_SOYAD}} ve [ALICI_AD_SOYAD]
const PATTERN = /\{\{([^{}\n]*)\}\}|\[([A-Za-zÇĞİÖŞÜçğıöşü][^[\]\n{}]{1,59})\]/g
const LEGACY_BRACKET = /^\s*ALICI_AD_SOYAD\s*$/

export type Segment =
  | { type: "text"; text: string }
  | { type: "auto"; key: AutoKey; raw: string }
  | { type: "fill"; label: string; raw: string }
  | { type: "unknown"; raw: string }

/** Metni düz yazı, otomatik alan, doldurulacak alan ve hatalı alan parçalarına ayırır. */
export function parseTemplate(text: string, scope: FieldScope): Segment[] {
  const out: Segment[] = []
  const allowed = new Set<string>(autoFieldsFor(scope).map((f) => f.key))
  let last = 0
  for (const m of text.matchAll(PATTERN)) {
    if (m.index > last) out.push({ type: "text", text: text.slice(last, m.index) })
    last = m.index + m[0].length
    if (m[1] === undefined && !LEGACY_BRACKET.test(m[2])) {
      out.push({ type: "fill", label: m[2].trim(), raw: m[0] })
      continue
    }
    const name = (m[1] ?? m[2]).trim().toUpperCase()
    const key = name === "AD_SOYAD" ? "ALICI_AD_SOYAD" : name
    if (allowed.has(key)) out.push({ type: "auto", key: key as AutoKey, raw: m[0] })
    else out.push({ type: "unknown", raw: m[0] })
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) })
  return out
}

export type TemplateAnalysis = { fills: string[]; autos: AutoKey[]; unknown: string[] }

export function analyzeTemplate(scope: FieldScope, ...texts: string[]): TemplateAnalysis {
  const fills = new Set<string>()
  const autos = new Set<AutoKey>()
  const unknown = new Set<string>()
  for (const seg of texts.flatMap((t) => parseTemplate(t, scope))) {
    if (seg.type === "fill") fills.add(seg.label)
    else if (seg.type === "auto") autos.add(seg.key)
    else if (seg.type === "unknown") unknown.add(seg.raw)
  }
  // Eksik kapanmış süslü parantez de yazım hatasıdır
  for (const t of texts) if (/\{\{|\}\}/.test(t.replace(PATTERN, ""))) unknown.add("{{ … }}")
  return { fills: [...fills], autos: [...autos], unknown: [...unknown] }
}

const own = (o: Record<string, string | undefined>, k: string) =>
  Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined

/** Tek geçişte doldurur; girilen değerin içindeki metin yeniden alan sayılmaz. */
export function renderTemplate(text: string, scope: FieldScope, auto: AutoValues, fills: FillValues = {}): string {
  return parseTemplate(text, scope)
    .map((s) =>
      s.type === "text"
        ? s.text
        : s.type === "auto"
          ? own(auto, s.key)?.trim() || s.raw
          : s.type === "fill"
            ? own(fills, s.label)?.trim() || s.raw
            : s.raw
    )
    .join("")
}

export const missingFills = (labels: string[], values: FillValues) => labels.filter((l) => !own(values, l)?.trim())
export const missingAutos = (keys: AutoKey[], values: AutoValues) => keys.filter((k) => !own(values, k)?.trim())
export const autoLabel = (key: AutoKey) => AUTO_FIELDS.find((f) => f.key === key)?.label ?? key

/** Alan adından uygun giriş türünü seçer */
export function fillInputType(label: string): "date" | "time" | "long" | "text" {
  const l = label.toLocaleLowerCase("tr-TR")
  if (/metni$|açıklama|detay|gerekçe/.test(l)) return "long"
  if (/tarihi?$/.test(l)) return "date"
  if (/(^|\s)saati?$/.test(l) && !/ders saati?$/.test(l)) return "time"
  return "text"
}

/** 2026-12-03 → 03.12.2026 (diğer değerler aynen) */
export function formatFillValue(label: string, value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return m && fillInputType(label) === "date" ? `${m[3]}.${m[2]}.${m[1]}` : value
}

export function formatFills(values: FillValues): FillValues {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, formatFillValue(k, v)]))
}

export function formatTrDate(value: Date | string): string {
  return new Date(value).toLocaleDateString("tr-TR", {
    timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric",
  })
}

/** İmleç konumuna alan ekler */
export function insertAtCursor(value: string, token: string, selectionStart: number, selectionEnd: number) {
  const start = Math.max(0, selectionStart)
  const end = Math.max(start, selectionEnd)
  return { value: `${value.slice(0, start)}${token}${value.slice(end)}`, caret: start + token.length }
}
