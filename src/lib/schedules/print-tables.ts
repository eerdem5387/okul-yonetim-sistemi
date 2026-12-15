import { desktopBridge } from "@/lib/desktop"

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
}

// A4 yatay, 8 mm kenar boşluğu → yazdırılabilir alan 281 × 194 mm (CSS px, 96 dpi)
const PAGE_WIDTH_PX = Math.floor((281 / 25.4) * 96)
const PAGE_HEIGHT_PX = Math.floor((194 / 25.4) * 96) - 8
/** Tek sayfaya sığan tabloda yazı bu boyuta kadar büyütülür */
const MAX_FONT_PX = 30
/** Birden çok sayfaya taşan tabloda (ör. öğrenci matrisi) üst sınır */
const MULTI_PAGE_MAX_FONT_PX = 14
const MIN_FONT_PX = 9

/**
 * Her tabloyu sayfaya göre büyütür: sayfa genişliğini aşmadan, mümkünse tek sayfaya
 * sığan en büyük yazı boyutu; tek sayfaya hiç sığmıyorsa genişliğe sığan (üst sınırlı)
 * en büyük boyut seçilir.
 */
function fitSections(doc: Document) {
  const sections = [...doc.querySelectorAll<HTMLElement>("section")]
  const heading = doc.querySelector<HTMLElement>("h1")
  const headingHeight = heading ? heading.offsetHeight + 6 : 0

  const fits = (section: HTMLElement, size: number, maxHeight: number | null) => {
    section.style.fontSize = `${size}px`
    if (section.scrollWidth > section.clientWidth + 1) return false
    const table = section.querySelector("table")
    if (table && table.scrollWidth > section.clientWidth + 1) return false
    return maxHeight === null || section.offsetHeight <= maxHeight
  }

  sections.forEach((section, index) => {
    const available = PAGE_HEIGHT_PX - (index === 0 ? headingHeight : 0)
    for (let size = MAX_FONT_PX; size >= MIN_FONT_PX; size -= 0.5) {
      if (fits(section, size, available)) return
    }
    for (let size = MULTI_PAGE_MAX_FONT_PX; size >= MIN_FONT_PX; size -= 0.5) {
      if (fits(section, size, null)) return
    }
    section.style.fontSize = `${MIN_FONT_PX}px`
  })
}

/** Verilen alandaki tabloları sade bir baskı sayfasında açar. Tablo yoksa false döner. */
export function printTables(root: ParentNode | null, title: string): boolean {
  const tables = [...(root?.querySelectorAll("table") ?? [])]
  if (tables.length === 0) return false

  const html = tables
    .map((table) => {
      const copy = table.cloneNode(true) as HTMLTableElement
      copy.querySelectorAll("svg, [data-print-hide]").forEach((el) => el.remove())
      copy.querySelectorAll<HTMLElement>("*").forEach((el) => {
        el.removeAttribute("class")
        el.removeAttribute("style")
      })
      copy.removeAttribute("class")
      copy.removeAttribute("style")
      const caption = table.dataset.printTitle
      return `<section>${caption ? `<h2>${escapeHtml(caption)}</h2>` : ""}${copy.outerHTML}</section>`
    })
    .join("")

  const frame = document.createElement("iframe")
  // Ölçüm yapılabilsin diye sayfa genişliğinde, ekran dışında
  frame.style.cssText = `position:fixed;left:-${PAGE_WIDTH_PX + 200}px;top:0;width:${PAGE_WIDTH_PX + 40}px;height:200px;border:0;visibility:hidden`
  frame.srcdoc = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page { size: A4 landscape; margin: 8mm }
    html, body { margin: 0; padding: 0 }
    body { font: 9px/1.2 Arial, sans-serif; color: #000; width: ${PAGE_WIDTH_PX}px }
    h1 { font-size: 18px; margin: 0 0 6px }
    h2 { font-size: 1.15em; margin: 0 0 0.3em }
    section { font-size: 9px }
    section + section { break-before: page }
    table { border-collapse: collapse; width: 100% }
    th, td { border: 1px solid #666; padding: 0.15em 0.3em; vertical-align: top; text-align: left }
    th { background: #eee; font-weight: bold } tr { break-inside: avoid } p { margin: 0 }
    span { display: block }
    button { all: unset; display: block }
    @media print { body { width: auto } }
  </style></head><body><h1>${escapeHtml(title)}</h1>${html}</body></html>`
  frame.onload = () => {
    const win = frame.contentWindow
    if (!win) return
    fitSections(frame.contentDocument!)
    // Masaüstü uygulaması: iframe içinden yazdırma desteklenmez, hazırlanan sayfa uygulamanın
    // yazdırma penceresinde açılır
    const desktop = desktopBridge()
    if (desktop) {
      const page = `<!doctype html>${frame.contentDocument!.documentElement.outerHTML}`
      frame.remove()
      desktop.printHtml(page, title).catch(() => {})
      return
    }
    win.onafterprint = () => frame.remove()
    win.focus()
    win.print()
  }
  document.body.appendChild(frame)
  return true
}
