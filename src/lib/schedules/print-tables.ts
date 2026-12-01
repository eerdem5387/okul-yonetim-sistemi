function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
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
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"
  frame.srcdoc = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page { size: A4 landscape; margin: 8mm }
    body { font: 9px/1.25 Arial, sans-serif; color: #111; margin: 0 }
    h1 { font-size: 14px; margin: 0 0 6px } h2 { font-size: 11px; margin: 0 0 4px }
    section { margin-bottom: 10px }
    table { border-collapse: collapse; width: 100% }
    th, td { border: 1px solid #888; padding: 2px 3px; vertical-align: top; text-align: left }
    th { background: #eee } tr { break-inside: avoid } p { margin: 0 }
    span { display: block }
    button { all: unset; display: block }
  </style></head><body><h1>${escapeHtml(title)}</h1>${html}</body></html>`
  frame.onload = () => {
    const win = frame.contentWindow
    if (!win) return
    win.onafterprint = () => frame.remove()
    win.focus()
    win.print()
  }
  document.body.appendChild(frame)
  return true
}
