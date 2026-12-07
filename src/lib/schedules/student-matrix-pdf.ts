import type { MatrixDayItem } from "@/lib/schedules/student-matrix-cells"

/**
 * Öğrenci etüt programı — şube başına bir PDF (A4 yatay), panoya asılmak üzere.
 *
 * Tablo tarayıcı tuvaline yüksek çözünürlükte çizilir (Türkçe karakterler için yazı tipi
 * gömmeye gerek kalmaz) ve PDF'e görüntü olarak konur. Satırlar sayfayı doldurur; her
 * hücredeki yazı, o hücreye sığan en büyük boyutta yazılır.
 */

export type MatrixPdfRow = {
  firstName: string
  lastName: string
  className?: string | null
  days: Record<string, { items: MatrixDayItem[]; hasConflict: boolean } | undefined>
}

type Weekday = { dayOfWeek: number; label: string }

const DPI = 220
const MM = DPI / 25.4
const PAGE_W = Math.round(297 * MM)
const PAGE_H = Math.round(210 * MM)
const MARGIN = 7 * MM
const TITLE_H = 13 * MM
const HEADER_H = 11 * MM
/** Bundan kısa satırla tek sayfaya sığmayan şube ikinci sayfaya geçer */
const MIN_ROW_H = 11 * MM
/** Az öğrencili şubede satırlar aşırı uzamasın */
const MAX_ROW_H = 32 * MM
const NAME_COL_RATIO = 0.17
const CELL_PAD = 1.6 * MM
const FONT = `Arial, "Helvetica Neue", Helvetica, sans-serif`
const LINE_H = 1.14
const META_RATIO = 0.74
/** Hücre yazısı en fazla bu boyutta (≈ 6 mm) — tek kelimelik hücreler dev olmasın */
const MAX_FONT = 6 * MM
const MIN_FONT = 1.6 * MM

const KIND_COLOR: Record<MatrixDayItem["kind"], string> = {
  CLUB: "#78350f",
  STUDY_GROUP: "#4c1d95",
  GRADE_EXAM: "#0c4a6e",
}

type Entry = { title: string; meta: string; color: string }

/** "Oyun Programlama 1 · Oyun Programlama 1" → "Oyun Programlama 1" */
function dedupeLabel(label: string): string {
  const parts = label.split(/\s*·\s*/).map((p) => p.trim()).filter(Boolean)
  return [...new Set(parts)].join(" · ")
}

/** Aynı etkinliği (ad + derslik) tek girişte toplar; öğretmenler birleşir. */
function cellEntries(cell: MatrixPdfRow["days"][string]): { entries: Entry[]; conflict: boolean } {
  const items = cell?.items ?? []
  const conflict = !!cell?.hasConflict && items.length > 1
  const map = new Map<string, { title: string; teachers: string[]; room: string; color: string }>()
  for (const it of items) {
    const title = dedupeLabel(it.label)
    const room = it.room?.trim() ?? ""
    const key = `${it.kind}|${title}|${room}`
    let e = map.get(key)
    if (!e) {
      e = { title, teachers: [], room, color: conflict ? "#9f1239" : KIND_COLOR[it.kind] }
      map.set(key, e)
    }
    const t = it.teacher?.trim()
    if (t && !e.teachers.includes(t)) e.teachers.push(t)
  }
  return {
    conflict,
    entries: [...map.values()].map((e) => ({
      title: e.title,
      meta: [e.teachers.join(", "), e.room].filter(Boolean).join(" · "),
      color: e.color,
    })),
  }
}

type Line = { text: string; size: number; bold: boolean; color: string; gapBefore: number }

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] | null {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ""
  for (const w of words) {
    if (ctx.measureText(w).width > width) return null
    const next = cur ? `${cur} ${w}` : w
    if (ctx.measureText(next).width <= width) cur = next
    else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  return lines
}

/** Verilen yazı boyutunda satırlar; genişliğe sığmayan kelime varsa null. */
function layout(
  ctx: CanvasRenderingContext2D,
  entries: Entry[],
  width: number,
  size: number,
  boldTitle: boolean
): { lines: Line[]; height: number } | null {
  const lines: Line[] = []
  let height = 0
  entries.forEach((e, i) => {
    const parts: Array<{ text: string; size: number; bold: boolean; color: string }> = [
      { text: e.title, size, bold: boldTitle, color: e.color },
    ]
    if (e.meta) parts.push({ text: e.meta, size: size * META_RATIO, bold: false, color: "#334155" })
    parts.forEach((p, j) => {
      ctx.font = `${p.bold ? "700" : "400"} ${p.size}px ${FONT}`
      const wrapped = wrap(ctx, p.text, width)
      if (!wrapped) {
        height = Infinity
        return
      }
      wrapped.forEach((text, k) => {
        const gapBefore = i > 0 && j === 0 && k === 0 ? size * 0.45 : 0
        lines.push({ text, size: p.size, bold: p.bold, color: p.color, gapBefore })
        height += gapBefore + p.size * LINE_H
      })
    })
  })
  return Number.isFinite(height) ? { lines, height } : null
}

/** Hücreye sığan en büyük yazıyla, dikey ve yatay ortalı çizer. */
function drawFitted(
  ctx: CanvasRenderingContext2D,
  entries: Entry[],
  x: number,
  y: number,
  w: number,
  h: number,
  opts: { boldTitle: boolean; maxFont?: number; align?: "center" | "left" }
) {
  if (entries.length === 0) return
  const innerW = w - 2 * CELL_PAD
  const innerH = h - 2 * CELL_PAD
  let lo = MIN_FONT
  let hi = Math.min(opts.maxFont ?? MAX_FONT, innerH / LINE_H)
  let best = layout(ctx, entries, innerW, lo, opts.boldTitle)
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2
    const res = layout(ctx, entries, innerW, mid, opts.boldTitle)
    if (res && res.height <= innerH) {
      lo = mid
      best = res
    } else hi = mid
  }
  if (!best) return
  const align = opts.align ?? "center"
  let cy = y + CELL_PAD + Math.max(0, (innerH - best.height) / 2)
  ctx.textBaseline = "top"
  ctx.textAlign = align
  const tx = align === "center" ? x + w / 2 : x + CELL_PAD
  for (const line of best.lines) {
    cy += line.gapBefore
    ctx.font = `${line.bold ? "700" : "400"} ${line.size}px ${FONT}`
    ctx.fillStyle = line.color
    ctx.fillText(line.text, tx, cy + line.size * (LINE_H - 1) * 0.5)
    cy += line.size * LINE_H
  }
}

function drawPage(
  title: string,
  subtitle: string,
  weekdays: Weekday[],
  rows: MatrixPdfRow[]
): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = PAGE_W
  canvas.height = PAGE_H
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, PAGE_W, PAGE_H)

  const left = MARGIN
  const top = MARGIN
  const width = PAGE_W - 2 * MARGIN
  const nameW = width * NAME_COL_RATIO
  const dayW = (width - nameW) / Math.max(weekdays.length, 1)
  const bodyTop = top + TITLE_H + HEADER_H
  const rowH = Math.min(MAX_ROW_H, (PAGE_H - MARGIN - bodyTop) / Math.max(rows.length, 1))

  // Başlık şeridi
  ctx.fillStyle = "#0f172a"
  ctx.fillRect(left, top, width, TITLE_H)
  ctx.textBaseline = "middle"
  ctx.textAlign = "left"
  ctx.fillStyle = "#fff"
  ctx.font = `700 ${7 * MM}px ${FONT}`
  ctx.fillText(title, left + 3 * MM, top + TITLE_H / 2)
  ctx.textAlign = "right"
  ctx.fillStyle = "#cbd5e1"
  ctx.font = `400 ${3.6 * MM}px ${FONT}`
  ctx.fillText(subtitle, left + width - 3 * MM, top + TITLE_H / 2)

  // Gün başlıkları
  const headerTop = top + TITLE_H
  ctx.fillStyle = "#1e293b"
  ctx.fillRect(left, headerTop, width, HEADER_H)
  ctx.fillStyle = "#fff"
  ctx.textAlign = "center"
  ctx.font = `700 ${5 * MM}px ${FONT}`
  ctx.fillText("Öğrenci", left + nameW / 2, headerTop + HEADER_H / 2)
  weekdays.forEach((d, i) => {
    ctx.fillText(d.label, left + nameW + dayW * i + dayW / 2, headerTop + HEADER_H / 2)
  })

  // Satırlar
  rows.forEach((row, r) => {
    const y = bodyTop + rowH * r
    if (r % 2 === 1) {
      ctx.fillStyle = "#f8fafc"
      ctx.fillRect(left, y, width, rowH)
    }
    drawFitted(
      ctx,
      [{ title: `${row.firstName} ${row.lastName}`.replace(/\s+/g, " ").trim(), meta: "", color: "#0f172a" }],
      left,
      y,
      nameW,
      rowH,
      { boldTitle: true, align: "left", maxFont: 6.5 * MM }
    )
    weekdays.forEach((d, i) => {
      const x = left + nameW + dayW * i
      const { entries, conflict } = cellEntries(row.days[String(d.dayOfWeek)])
      if (conflict) {
        ctx.fillStyle = "#ffe4e6"
        ctx.fillRect(x, y, dayW, rowH)
      }
      drawFitted(ctx, entries, x, y, dayW, rowH, { boldTitle: true })
    })
  })

  // Izgara
  const bodyH = rowH * rows.length
  ctx.strokeStyle = "#475569"
  ctx.lineWidth = Math.max(2, 0.25 * MM)
  ctx.beginPath()
  for (let r = 0; r <= rows.length; r++) {
    const y = bodyTop + rowH * r
    ctx.moveTo(left, y)
    ctx.lineTo(left + width, y)
  }
  const xs = [left, left + nameW, ...weekdays.map((_, i) => left + nameW + dayW * (i + 1))]
  for (const x of xs) {
    ctx.moveTo(x, headerTop)
    ctx.lineTo(x, bodyTop + bodyH)
  }
  ctx.stroke()
  ctx.strokeRect(left, top, width, TITLE_H + HEADER_H + bodyH)

  return canvas
}

function sortRows(rows: MatrixPdfRow[]): MatrixPdfRow[] {
  return [...rows].sort(
    (a, b) =>
      a.lastName.localeCompare(b.lastName, "tr", { sensitivity: "base" }) ||
      a.firstName.localeCompare(b.firstName, "tr", { sensitivity: "base" })
  )
}

/** Bir şubenin PDF'i (gerekirse birden çok sayfa). */
export async function buildSectionPdf(
  sectionName: string,
  weekdays: Weekday[],
  rows: MatrixPdfRow[]
): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true })
  const sorted = sortRows(rows)
  const perPage = Math.max(
    1,
    Math.floor((PAGE_H - 2 * MARGIN - TITLE_H - HEADER_H) / MIN_ROW_H)
  )
  const pages = Math.max(1, Math.ceil(sorted.length / perPage))
  // Sayfalara eşit dağıt (ör. 26 öğrenci → 13 + 13)
  const size = Math.ceil(sorted.length / pages)
  const stamp = new Date().toLocaleDateString("tr-TR")
  for (let p = 0; p < pages; p++) {
    const chunk = sorted.slice(p * size, (p + 1) * size)
    const subtitle = `Öğrenci etüt programı · ${sorted.length} öğrenci · ${stamp}${
      pages > 1 ? ` · Sayfa ${p + 1}/${pages}` : ""
    }`
    const canvas = drawPage(sectionName, subtitle, weekdays, chunk)
    if (p > 0) doc.addPage("a4", "landscape")
    doc.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 297, 210, undefined, "FAST")
  }
  return doc.output("blob")
}

/** Satırları şubeye göre ayırır: [["6/A", rows], …]; şubesizler en sonda. */
export function splitRowsBySection(gradeLevel: number, rows: MatrixPdfRow[]): Array<[string, MatrixPdfRow[]]> {
  const map = new Map<string, MatrixPdfRow[]>()
  for (const row of rows) {
    const key = row.className?.trim() || `${gradeLevel}. Sınıf (şubesiz)`
    const list = map.get(key) ?? []
    list.push(row)
    map.set(key, list)
  }
  return [...map.entries()].sort((a, b) => {
    const an = a[0].includes("şubesiz") ? 1 : 0
    const bn = b[0].includes("şubesiz") ? 1 : 0
    return an - bn || a[0].localeCompare(b[0], "tr", { numeric: true })
  })
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Şube adından dosya adı: "6/A" → "6-A Öğrenci Etüt Programı.pdf" */
export function sectionPdfFileName(sectionName: string): string {
  return `${sectionName.replace(/[/\\:*?"<>|]+/g, "-")} Öğrenci Etüt Programı.pdf`
}
