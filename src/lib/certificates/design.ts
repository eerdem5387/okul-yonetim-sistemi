/**
 * Levent College sertifika tasarımı — tüm faaliyet sertifikalarının ortak sayfa düzeni.
 *
 * Her şablon (dil, spor, sanat, gezi, turnuva, proje, kulüp…) yalnızca kendi metnini ve verisini
 * bir CertificatePage modeline dönüştürür; görünüm burada tek yerden üretilir.
 *
 * KURAL: Bir sertifika sayfası yalnızca TEK öğrenciye aittir. Her sayfa `data-lc-page` taşır ve
 * `data-lc-student` ile o öğrencinin sırasını belirtir; toplu indirmede PDF bu işaretlere göre
 * öğrenci başına ayrı dosyalara bölünür.
 */

export const NAVY = "#1a237e"
export const GOLD = "#c8a96e"
const GOLD_DARK = "#a8864a"
const GOLD_LIGHT = "#e8d5a3"
/** generatePDF bu yolu base64 logoya çevirir */
const LOGO = "/logo.png"

export interface CertificateHighlight {
  value: string
  suffix?: string
  label: string
}

export interface CertificateDetail {
  label: string
  value: string
}

export interface CertificateSignature {
  name: string
  title: string
}

export interface CertificateRecipient {
  firstName: string
  lastName: string
  tcNumber: string
}

export interface CertificatePage {
  /** "Participation", "Achievement", "Artwork Creation"… → "Certificate of …" */
  kind: string
  /** Başlık altı küçük satır, örn. "Language Education Programme" */
  programmeKind: string
  recipient: CertificateRecipient
  /** Varsayılan: "This is to certify that" */
  certifyLine?: string
  /** İsimden sonra gelen cümle. Değerler `b()` / `esc()` ile kaçışlanmış HTML olmalı. */
  statement: string
  highlights?: CertificateHighlight[]
  /** Uzun serbest metin (eser / proje / turnuva açıklaması) için çerçeveli alan */
  quote?: { label: string; text: string }
  details: CertificateDetail[]
  signatures: [CertificateSignature, CertificateSignature]
  certificateNo: string
  /** ISO tarih — düzenlenme tarihi */
  issuedAt: string
  /** ISO tarih — akademik yılın hesaplanması için faaliyet başlangıcı */
  startDate: string
}

export interface EvidencePage {
  title: string
  recipient: CertificateRecipient
  imageUrl: string
  note: string
}

// ---------------------------------------------------------------------------
// Yardımcılar (şablonlar da kullanır)
// ---------------------------------------------------------------------------

export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/** Cümle içinde vurgulu (kaçışlanmış) değer */
export function b(value: unknown): string {
  return `<b>${esc(value)}</b>`
}

export function formatCertDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Istanbul" })
}

function formatShortMonth(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "Europe/Istanbul" })
}

function sameDay(a: string, b: string): boolean {
  return formatCertDate(a) === formatCertDate(b)
}

/** "7 September 2026" veya "7 September 2026 – 18 June 2027" (cümle içi) */
export function periodSentence(start: string, end: string): string {
  return sameDay(start, end) ? `on ${b(formatCertDate(start))}` : `from ${b(formatCertDate(start))} to ${b(formatCertDate(end))}`
}

/** Detay satırı için kısa dönem: "12 March 2027" veya "Sep 2026 – Jun 2027" */
export function periodShort(start: string, end: string): string {
  if (sameDay(start, end)) return formatCertDate(start)
  const s = new Date(start)
  const e = new Date(end)
  const days = Math.round((e.getTime() - s.getTime()) / 86_400_000)
  if (days < 60) return `${formatCertDate(start)} – ${formatCertDate(end)}`
  return `${formatShortMonth(start)} – ${formatShortMonth(end)}`
}

/** Faaliyet tarihinden akademik yıl: Ağustos ve sonrası yeni yıl başlar → "2026–2027" */
export function academicYearOf(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const y = d.getFullYear()
  const start = d.getMonth() >= 7 ? y : y - 1
  return `${start}–${start + 1}`
}

/**
 * Kalıcı sertifika numarası: aynı öğrenci + aynı faaliyet her çıktıda aynı numarayı alır.
 * (Eskiden Date.now() kullanıldığı için her indirmede değişiyordu.)
 */
export function stableCertificateNo(code: string, startDate: string, ...seed: string[]): string {
  let h = 0x811c9dc5
  for (const ch of [code, startDate, ...seed].join("|")) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193) >>> 0
  }
  const year = academicYearOf(startDate).replace(/\d\d(\d\d)–\d\d(\d\d)/, "$1$2") || "0000"
  return `LC-${year}-${code}-${h.toString(36).toUpperCase().padStart(6, "0").slice(-6)}`
}

// ---------------------------------------------------------------------------
// Görsel öğeler
// ---------------------------------------------------------------------------

function corner(rot: number): string {
  return `<svg class="lc-corner" style="transform:rotate(${rot}deg)" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg">
  <path d="M2 40 V2 H40" fill="none" stroke="${GOLD}" stroke-width="1.6"/>
  <path d="M8 30 V8 H30" fill="none" stroke="${GOLD}" stroke-width="0.7"/>
  <path d="M2 2 L12 12" stroke="${GOLD}" stroke-width="0.7"/>
  <rect x="9" y="9" width="6" height="6" transform="rotate(45 12 12)" fill="${GOLD}"/>
</svg>`
}

function seal(uid: string): string {
  return `<svg class="lc-seal" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
  <defs><path id="lc-ring-${uid}" d="M60,60 m-41,0 a41,41 0 1,1 82,0 a41,41 0 1,1 -82,0"/></defs>
  <circle cx="60" cy="60" r="58" fill="${GOLD}"/>
  <circle cx="60" cy="60" r="55" fill="${NAVY}"/>
  <circle cx="60" cy="60" r="51.5" fill="none" stroke="${GOLD}" stroke-width="0.8"/>
  <circle cx="60" cy="60" r="31" fill="#fff" stroke="${GOLD}" stroke-width="1.2"/>
  <text font-family="Inter, Arial, sans-serif" font-size="8" font-weight="600" fill="${GOLD_LIGHT}">
    <textPath href="#lc-ring-${uid}" startOffset="0" textLength="250" lengthAdjust="spacing">LEVENT COLLEGE ✦ IB PROGRAMME ✦ OFFICIAL SEAL ✦</textPath>
  </text>
  <image href="${LOGO}" x="36" y="36" width="48" height="48"/>
</svg>`
}

function frame(): string {
  return `<div class="lc-frame-outer"></div><div class="lc-frame-inner"></div>
  <div class="lc-corners">${corner(0)}${corner(90)}${corner(270)}${corner(180)}</div>`
}

/** Metin uzunluğuna göre yazı boyutu sınıfı — sertifika her zaman tek sayfaya sığar */
function sizeClass(text: string, medium: number, long: number): string {
  const n = text.replace(/<[^>]+>/g, "").length
  return n > long ? " lc-xlong" : n > medium ? " lc-long" : ""
}

function renderPage(p: CertificatePage, studentIndex: number, uid: string): string {
  const fullName = `${p.recipient.firstName} ${p.recipient.lastName}`.trim()
  const year = academicYearOf(p.startDate)
  const highlights = (p.highlights ?? []).filter((h) => h.value.trim())
  const nameClass = fullName.length > 30 ? " lc-xlong" : fullName.length > 22 ? " lc-long" : ""
  const statementClass = sizeClass(p.statement, 330, 520)
  const quoteClass = p.quote ? sizeClass(p.quote.text, 220, 420) : ""
  const crowded = !!p.quote && highlights.length > 0

  return `
<section class="lc-page${crowded ? " lc-crowded" : ""}" data-lc-page data-lc-student="${studentIndex}">
  ${frame()}
  <img class="lc-watermark" src="${LOGO}" alt=""/>
  <div class="lc-content">
    <header class="lc-head">
      <img class="lc-logo" src="${LOGO}" alt="Levent College"/>
      <div class="lc-school">LEVENT COLLEGE</div>
      <div class="lc-school-sub">IB Programme${year ? ` · Academic Year ${esc(year)}` : ""}</div>
    </header>

    <div class="lc-title-block">
      <div class="lc-title">Certificate</div>
      <div class="lc-title-of">of ${esc(p.kind)}</div>
      <div class="lc-programme-kind"><span></span>${esc(p.programmeKind)}<span></span></div>
    </div>

    <div class="lc-recipient">
      <div class="lc-certify">${esc(p.certifyLine ?? "This is to certify that")}</div>
      <div class="lc-name${nameClass}">${esc(fullName)}</div>
      <div class="lc-ornament"><span></span><i></i><span></span></div>
      <p class="lc-statement${statementClass}">${p.statement}</p>
    </div>

    ${
      p.quote
        ? `<div class="lc-quote${quoteClass}"><div class="lc-quote-label">${esc(p.quote.label)}</div><div class="lc-quote-text">${esc(p.quote.text)}</div></div>`
        : ""
    }

    ${
      highlights.length
        ? `<div class="lc-highlights">${highlights
            .map(
              (h) =>
                `<div class="lc-hl"><div class="lc-hl-value${
                  h.value.length > 28 ? " lc-hl-xlong" : h.value.length > 14 ? " lc-hl-long" : ""
                }">${esc(h.value)}${h.suffix ? `<span>${esc(h.suffix)}</span>` : ""}</div><div class="lc-hl-label">${esc(h.label)}</div></div>`
            )
            .join(`<div class="lc-hl-sep"></div>`)}</div>`
        : ""
    }

    <div class="lc-details" style="grid-template-columns: repeat(${Math.max(1, p.details.length)}, 1fr)">
      ${p.details.map((d) => `<div><div class="lc-d-label">${esc(d.label)}</div><div class="lc-d-value">${esc(d.value || "—")}</div></div>`).join("")}
    </div>

    <footer class="lc-signs">
      ${signature(p.signatures[0])}
      ${seal(uid)}
      ${signature(p.signatures[1])}
    </footer>

    <div class="lc-meta">
      <span>Certificate No. <b>${esc(p.certificateNo)}</b></span>
      <span>Issued ${esc(formatCertDate(p.issuedAt))}</span>
      <span>TR ID No. ${esc(p.recipient.tcNumber || "—")}</span>
    </div>
  </div>
</section>`
}

function signature(s: CertificateSignature): string {
  return `<div class="lc-sign">
    <div class="lc-sign-space"></div>
    <div class="lc-sign-line"></div>
    <div class="lc-sign-name">${esc(s.name || " ")}</div>
    <div class="lc-sign-title">${esc(s.title)}</div>
  </div>`
}

function renderEvidence(e: EvidencePage, studentIndex: number): string {
  const fullName = `${e.recipient.firstName} ${e.recipient.lastName}`.trim()
  return `
<section class="lc-page lc-evidence" data-lc-page data-lc-student="${studentIndex}">
  ${frame()}
  <div class="lc-content">
    <header class="lc-head lc-head-small">
      <img class="lc-logo" src="${LOGO}" alt="Levent College"/>
      <div class="lc-school">LEVENT COLLEGE</div>
      <div class="lc-school-sub">IB Programme · Attachment</div>
    </header>
    <div class="lc-ev-title">${esc(e.title)}</div>
    <div class="lc-ev-name">${esc(fullName)}</div>
    <div class="lc-ev-image"><img src="${esc(e.imageUrl)}" alt="${esc(e.title)}"/></div>
    <div class="lc-meta"><span>${esc(e.note)}</span><span>TR ID No. ${esc(e.recipient.tcNumber || "—")}</span></div>
  </div>
</section>`
}

// ---------------------------------------------------------------------------
// Belge
// ---------------------------------------------------------------------------

export interface StudentCertificate {
  page: CertificatePage
  /** Eser / ürün fotoğrafı eki — aynı öğrencinin ikinci sayfası */
  evidence?: EvidencePage | null
}

/**
 * Öğrenci başına bir sertifika (varsa ek sayfasıyla) üretir. Sayfalar asla birden fazla öğrenciyi
 * içermez; toplu PDF'te her öğrencinin sayfaları ardışıktır.
 */
export function renderCertificateDocument(title: string, students: StudentCertificate[]): string {
  const pages = students
    .map((s, i) => renderPage(s.page, i, String(i)) + (s.evidence?.imageUrl ? renderEvidence(s.evidence, i) : ""))
    .join("\n")
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
${pages}
</body>
</html>`
}

/** Bir sertifika HTML'indeki öğrenci başına sayfa sayıları (sırasıyla) */
export function countPagesPerStudent(html: string): number[] {
  const counts: number[] = []
  for (const m of html.matchAll(/data-lc-student="(\d+)"/g)) {
    const i = Number(m[1])
    counts[i] = (counts[i] ?? 0) + 1
  }
  return Array.from(counts, (c) => c ?? 0)
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400;1,500&family=Inter:wght@400;500;600&display=swap');
@page { size: A4; margin: 0; }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { background: #fff; }
body { font-family: 'Inter', Arial, sans-serif; color: #37474f; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.lc-page { position: relative; width: 210mm; height: 297mm; margin: 0 auto; background: #fffdf8; overflow: hidden; page-break-after: always; break-after: page; }
.lc-page:last-child { page-break-after: auto; break-after: auto; }
.lc-frame-outer { position: absolute; inset: 7mm; border: 1.1mm solid ${NAVY}; }
.lc-frame-inner { position: absolute; inset: 9.6mm; border: 0.35mm solid ${GOLD}; }
.lc-frame-inner::after { content: ''; position: absolute; inset: 1.1mm; border: 0.2mm solid ${GOLD_LIGHT}; }
.lc-corner { position: absolute; width: 15mm; height: 15mm; }
.lc-corners .lc-corner:nth-child(1) { top: 11.4mm; left: 11.4mm; }
.lc-corners .lc-corner:nth-child(2) { top: 11.4mm; right: 11.4mm; }
.lc-corners .lc-corner:nth-child(3) { bottom: 11.4mm; left: 11.4mm; }
.lc-corners .lc-corner:nth-child(4) { bottom: 11.4mm; right: 11.4mm; }
.lc-watermark { position: absolute; width: 125mm; left: 50%; top: 52%; transform: translate(-50%, -50%); opacity: 0.035; filter: grayscale(1); }

.lc-content { position: absolute; inset: 19mm 24mm 15mm; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; }

.lc-logo { width: 21mm; height: 21mm; object-fit: contain; }
.lc-school { font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 17pt; letter-spacing: 0.22em; color: ${NAVY}; margin-top: 3mm; }
.lc-school-sub { font-size: 7.5pt; font-weight: 600; letter-spacing: 0.32em; text-transform: uppercase; color: ${GOLD_DARK}; margin-top: 1.5mm; }

.lc-title { font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 46pt; line-height: 1; color: ${NAVY}; letter-spacing: 0.01em; }
.lc-title-of { font-family: 'Playfair Display', Georgia, serif; font-style: italic; font-size: 19pt; color: ${GOLD_DARK}; margin-top: 1mm; }
.lc-programme-kind { display: flex; align-items: center; justify-content: center; gap: 4mm; margin-top: 5mm; font-size: 7.5pt; font-weight: 600; letter-spacing: 0.3em; text-transform: uppercase; color: #607d8b; }
.lc-programme-kind span { width: 14mm; height: 0.3mm; background: ${GOLD}; flex-shrink: 0; }

.lc-certify { font-family: 'Playfair Display', Georgia, serif; font-style: italic; font-size: 12pt; color: #607d8b; }
.lc-name { font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 33pt; color: ${NAVY}; margin-top: 2mm; line-height: 1.15; }
.lc-name.lc-long { font-size: 27pt; }
.lc-name.lc-xlong { font-size: 22pt; }
.lc-ornament { display: flex; align-items: center; justify-content: center; gap: 2.5mm; margin: 3.5mm auto 0; }
.lc-ornament span { width: 32mm; height: 0.3mm; background: linear-gradient(90deg, transparent, ${GOLD}); }
.lc-ornament span:last-child { background: linear-gradient(90deg, ${GOLD}, transparent); }
.lc-ornament i { width: 2.2mm; height: 2.2mm; background: ${GOLD}; transform: rotate(45deg); }
.lc-statement { max-width: 150mm; margin: 6mm auto 0; font-size: 10.5pt; line-height: 1.75; color: #455a64; }
.lc-statement.lc-long { font-size: 9.5pt; line-height: 1.65; margin-top: 5mm; }
.lc-statement.lc-xlong { font-size: 8.6pt; line-height: 1.55; margin-top: 4mm; max-width: 158mm; }
.lc-statement b { color: ${NAVY}; font-weight: 600; }

.lc-quote { width: 100%; max-width: 150mm; border: 0.3mm solid ${GOLD_LIGHT}; border-left: 1mm solid ${GOLD}; border-radius: 1.5mm; background: #fff; padding: 3.5mm 5mm; text-align: left; }
.lc-quote-label { font-size: 6.5pt; font-weight: 600; letter-spacing: 0.24em; text-transform: uppercase; color: ${GOLD_DARK}; }
.lc-quote-text { font-family: 'Playfair Display', Georgia, serif; font-style: italic; font-size: 11pt; line-height: 1.5; color: ${NAVY}; margin-top: 1.5mm; display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-line; }
.lc-quote.lc-long .lc-quote-text { font-size: 9.5pt; }
.lc-quote.lc-xlong .lc-quote-text { font-size: 8.5pt; -webkit-line-clamp: 9; }

.lc-highlights { display: flex; align-items: stretch; justify-content: center; border: 0.3mm solid ${GOLD_LIGHT}; border-radius: 2mm; background: #fff; padding: 4mm 2mm; min-width: 110mm; max-width: 162mm; }
.lc-hl { padding: 0 8mm; }
.lc-hl-value { font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 22pt; color: ${NAVY}; line-height: 1.1; white-space: nowrap; }
.lc-hl .lc-hl-value.lc-hl-long { font-size: 15pt; white-space: normal; max-width: 70mm; }
.lc-hl .lc-hl-value.lc-hl-xlong { font-size: 12pt; white-space: normal; max-width: 110mm; line-height: 1.2; }
.lc-hl-value span { font-size: 10.5pt; color: #90a4ae; font-weight: 400; margin-left: 0.8mm; }
.lc-hl-label { font-size: 6.6pt; font-weight: 600; letter-spacing: 0.24em; text-transform: uppercase; color: ${GOLD_DARK}; margin-top: 1.2mm; }
.lc-hl-sep { width: 0.3mm; background: ${GOLD_LIGHT}; }

.lc-details { display: grid; width: 100%; border-top: 0.3mm solid ${GOLD_LIGHT}; border-bottom: 0.3mm solid ${GOLD_LIGHT}; padding: 3.5mm 0; }
.lc-details > div + div { border-left: 0.3mm solid ${GOLD_LIGHT}; }
.lc-d-label { font-size: 6.5pt; font-weight: 600; letter-spacing: 0.22em; text-transform: uppercase; color: #90a4ae; }
.lc-d-value { font-size: 9.5pt; font-weight: 600; color: ${NAVY}; margin-top: 1.2mm; padding: 0 3mm; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }

.lc-signs { display: grid; grid-template-columns: 1fr 30mm 1fr; align-items: end; gap: 10mm; width: 100%; }
.lc-sign-space { height: 12mm; }
.lc-sign-line { height: 0.3mm; background: ${NAVY}; opacity: 0.7; margin: 0 4mm; }
.lc-sign-name { font-family: 'Playfair Display', Georgia, serif; font-weight: 600; font-size: 12pt; color: ${NAVY}; margin-top: 2mm; min-height: 5mm; }
.lc-sign-title { font-size: 7pt; font-weight: 600; letter-spacing: 0.22em; text-transform: uppercase; color: #78909c; margin-top: 0.8mm; }
.lc-seal { width: 30mm; height: 30mm; }

.lc-meta { display: flex; justify-content: center; gap: 6mm; font-size: 7pt; color: #9aa5ad; letter-spacing: 0.06em; }
.lc-meta b { color: #78909c; font-weight: 600; }

/* Hem açıklama kutusu hem öne çıkan değerler olan sayfalarda dikey boşluk daraltılır */
.lc-crowded .lc-title { font-size: 40pt; }
.lc-crowded .lc-content { inset: 17mm 24mm 14mm; }
.lc-crowded .lc-statement { margin-top: 4mm; }
.lc-crowded .lc-highlights { padding: 3mm 2mm; }
.lc-crowded .lc-hl-value { font-size: 19pt; }

/* Ek sayfa (eser / ürün fotoğrafı) */
.lc-evidence .lc-content { justify-content: flex-start; gap: 6mm; }
.lc-head-small .lc-logo { width: 15mm; height: 15mm; }
.lc-head-small .lc-school { font-size: 13pt; margin-top: 2mm; }
.lc-ev-title { font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 22pt; color: ${NAVY}; margin-top: 4mm; }
.lc-ev-name { font-family: 'Playfair Display', Georgia, serif; font-style: italic; font-size: 13pt; color: ${GOLD_DARK}; margin-top: -3mm; }
.lc-ev-image { flex: 1; width: 100%; min-height: 0; display: flex; align-items: center; justify-content: center; border: 0.3mm solid ${GOLD_LIGHT}; border-radius: 2mm; background: #fff; padding: 4mm; }
.lc-ev-image img { max-width: 100%; max-height: 100%; object-fit: contain; }
`
