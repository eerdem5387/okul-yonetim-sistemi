import { groupCellItems, itemMeta, shortLabel, type MatrixDayItem } from "@/lib/schedules/student-matrix-cells"

type Row = {
  firstName: string
  lastName: string
  hasConflict: boolean
  hasEmptyDay: boolean
  days: Record<string, { items: MatrixDayItem[]; hasConflict: boolean } | undefined>
}

function esc(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
}

// A4, CSS px (96 dpi): 210 × 297 mm; kenar boşluğu 7 mm
const MM = 96 / 25.4
const MARGIN_MM = 7
const SHORT = (210 - 2 * MARGIN_MM) * MM - 4
const LONG = (297 - 2 * MARGIN_MM) * MM - 4
/** Bunun altına küçültmek okunmaz; gerekirse sayfa bölünür (başlık satırı tekrarlanır). */
const MIN_SCALE = 0.5
/** Hücre yazısı en fazla bu kat büyütülür (tek dersli hücreler dev görünmesin) */
const MAX_TEXT_BOOST = 2.2

const KIND_COLOR: Record<MatrixDayItem["kind"], string> = {
  CLUB: "#451a03",
  STUDY_GROUP: "#4c1d95",
  GRADE_EXAM: "#0c4a6e",
}

function cellHtml(cell: Row["days"][string]): string {
  const items = cell?.items ?? []
  if (items.length === 0) return ""
  const conflict = !!cell?.hasConflict && items.length > 1
  const entries = conflict ? items.map((item) => ({ item, count: 1 })) : groupCellItems(items)
  return `<div class="c">${entries
    .map(({ item, count }) => {
      const meta = itemMeta(item)
      const color = conflict ? "#9f1239" : KIND_COLOR[item.kind]
      const weight = conflict || item.kind === "GRADE_EXAM" ? "700" : "500"
      return `<div class="it"><div class="lb" style="color:${color};font-weight:${weight}">${esc(shortLabel(item.label))}${
        count > 1 ? `&nbsp;<span class="x">×${count}</span>` : ""
      }</div>${meta ? `<div class="mt">${esc(meta)}</div>` : ""}</div>`
    })
    .join("")}</div>`
}

/**
 * Hücre boyutları (satır yüksekliği, sütun genişliği) olduğu gibi kalır; her hücredeki
 * yazı o hücreye sığan en büyük boyuta çıkarılır. Ölçüm, tabloyu her denemede yeniden
 * dizmemek için aynı genişlikte ayrı bir ölçüm kutusunda yapılır.
 */
function enlargeCellText(doc: Document, fit: HTMLElement) {
  const cells = [...doc.querySelectorAll<HTMLElement>("tbody td")]
    .map((td) => {
      const inner = td.querySelector<HTMLElement>(".c")
      if (!inner) return null
      const cs = doc.defaultView!.getComputedStyle(td)
      const availH = td.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
      const width = inner.clientWidth
      const base = parseFloat(doc.defaultView!.getComputedStyle(inner).fontSize)
      return { inner, availH, width, base }
    })
    .filter((c): c is NonNullable<typeof c> => c !== null && c.width > 0 && c.availH > 0)

  const probe = doc.createElement("div")
  probe.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;"
  fit.appendChild(probe)

  for (const cell of cells) {
    probe.className = cell.inner.className
    probe.innerHTML = cell.inner.innerHTML
    probe.style.width = `${cell.width}px`
    const fits = (k: number) => {
      probe.style.fontSize = `${cell.base * k}px`
      return probe.offsetHeight <= cell.availH + 0.5 && probe.scrollWidth <= cell.width + 0.5
    }
    if (!fits(1)) continue
    let lo = 1
    let hi = MAX_TEXT_BOOST
    if (fits(hi)) lo = hi
    else {
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2
        if (fits(mid)) lo = mid
        else hi = mid
      }
    }
    cell.inner.style.fontSize = `${cell.base * lo}px`
  }
  probe.remove()
}

/**
 * Tek sınıf düzeyinin öğrenci etüt tablosunu ekrandaki tasarımla yazdırır.
 * Tablo A4 sayfaya sığacak biçimde (dikey/yatay, hangisi daha büyük kalıyorsa) ölçeklenir.
 */
export function printStudentMatrix({
  grade,
  weekdays,
  rows,
}: {
  grade: number
  weekdays: Array<{ dayOfWeek: number; label: string }>
  rows: Row[]
}) {
  const stamp = new Date().toLocaleDateString("tr-TR")
  const body = rows
    .map((s) => {
      const nameCls = s.hasConflict ? "nm cf" : s.hasEmptyDay ? "nm em" : "nm"
      const cells = weekdays
        .map((d) => {
          const cell = s.days[String(d.dayOfWeek)]
          const conflict = !!cell?.hasConflict && (cell?.items.length ?? 0) > 1
          return `<td${conflict ? ' class="cfc"' : ""}>${cellHtml(cell)}</td>`
        })
        .join("")
      return `<tr><td class="${nameCls}"><div class="c">${esc(`${s.firstName} ${s.lastName}`.trim())}</div></td>${cells}</tr>`
    })
    .join("")

  const title = `${grade}. Sınıf — Öğrenci etüt programı`
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style id="page">@page { size: A4 landscape; margin: ${MARGIN_MM}mm }</style>
<style>
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact }
  html, body { margin: 0; padding: 0; background: #fff }
  body { font: 11px/1.3 "Inter", "Segoe UI", Arial, sans-serif; color: #0f172a }
  #sheet { border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden }
  .bar { display: flex; justify-content: space-between; align-items: baseline; background: #0f172a; color: #fff;
         padding: 7px 10px; font-size: 12px; font-weight: 700; letter-spacing: .02em }
  .bar .n { margin-left: 8px; font-weight: 400; color: #cbd5e1 }
  .bar .r { font-size: 10px; font-weight: 400; color: #94a3b8 }
  table { border-collapse: collapse; width: 100%; table-layout: fixed }
  thead { display: table-header-group }
  th { background: #1e293b; color: #fff; font-size: 11px; font-weight: 600; text-align: center;
       padding: 6px 4px; border: 1px solid #cbd5e1 }
  th:first-child { text-align: left; padding-left: 10px; background: #0f172a }
  td { border: 1px solid #e2e8f0; padding: 2px 5px; vertical-align: middle; background: #fff }
  tr { break-inside: avoid; page-break-inside: avoid }
  td.nm { font-weight: 500; padding-left: 10px }
  td.nm .c { font-size: 11.5px; line-height: 1.15 }
  .c { font-size: 11px; line-height: 1.2 }
  td.nm.cf { background: #fecdd3; color: #4c0519 }
  td.nm.em { background: #e0f2fe; color: #082f49 }
  td.cfc { background: #fff1f2 }
  .it + .it { margin-top: 0.15em }
  .lb { font-size: 1em }
  .x { font-size: 0.82em; font-weight: 400; color: #94a3b8 }
  .mt { font-size: 0.86em; color: #475569 }
</style></head><body><div id="fit"><div id="sheet">
  <div class="bar"><span>${grade}. SINIF<span class="n">${rows.length} öğrenci</span></span><span class="r">Öğrenci etüt programı · ${esc(stamp)}</span></div>
  <table><colgroup><col style="width:15%">${weekdays.map(() => `<col>`).join("")}</colgroup>
  <thead><tr><th>Öğrenci</th>${weekdays.map((d) => `<th>${esc(d.label)}</th>`).join("")}</tr></thead>
  <tbody>${body || `<tr><td colspan="${1 + weekdays.length}" style="text-align:center;color:#94a3b8;padding:16px">Öğrenci yok</td></tr>`}</tbody>
  </table></div></div></body></html>`

  const frame = document.createElement("iframe")
  // Ölçüm için gerçek boyutlu ama görünmez
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1200px;height:900px;border:0;opacity:0;pointer-events:none"
  frame.srcdoc = html
  frame.onload = () => {
    const win = frame.contentWindow
    const doc = frame.contentDocument
    const fit = doc?.getElementById("fit") as HTMLElement | null
    if (!win || !doc || !fit) return

    // Verilen ölçekte içerik sayfaya sığıyor mu? (ölçek s iken düzen genişliği pageW / s)
    const heightAt = (pageW: number, s: number) => {
      fit.style.width = `${pageW / s}px`
      return fit.offsetHeight * s
    }
    const best = (pageW: number, pageH: number) => {
      if (heightAt(pageW, 1) <= pageH) return 1
      let lo = MIN_SCALE
      let hi = 1
      if (heightAt(pageW, lo) > pageH) return lo
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2
        if (heightAt(pageW, mid) <= pageH) lo = mid
        else hi = mid
      }
      return lo
    }
    const land = best(LONG, SHORT)
    const port = best(SHORT, LONG)
    const landscape = land >= port
    const scale = landscape ? land : port
    const pageW = landscape ? LONG : SHORT

    fit.style.width = `${pageW / scale}px`
    fit.style.zoom = String(scale)
    enlargeCellText(doc, fit)
    doc.getElementById("page")!.textContent = `@page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: ${MARGIN_MM}mm }`

    win.onafterprint = () => frame.remove()
    win.focus()
    win.print()
  }
  document.body.appendChild(frame)
}
