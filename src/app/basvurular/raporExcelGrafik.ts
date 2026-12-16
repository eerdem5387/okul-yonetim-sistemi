/**
 * ExcelJS grafik desteklemediği için grafikleri (DrawingML) üretilmiş .xlsx dosyasına sonradan ekler.
 * Grafikler tablolardaki hücrelere bağlıdır: Excel'de veri değişirse grafik de güncellenir.
 */
import JSZip from "jszip"

export type GrafikSeri = { ad: string; adRef: string; degerRef: string; degerler: (number | null)[]; renk?: string; noktaRenkleri?: string[] }

export type GrafikTanim = {
  baslik: string
  tur: "sutun" | "yigilmis" | "yatay"
  kategoriRef: string
  kategoriler: string[]
  seriler: GrafikSeri[]
  /** Yerleşim: sol üst ve sağ alt hücre (0 tabanlı sütun, satır) */
  konum: { c1: number; r1: number; c2: number; r2: number }
  etiketDondur?: boolean
  degerEtiketi?: boolean
}

const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const metinOzellik = (boyut: number, kalin = false, renk = "374151", dondur = false) =>
  `<c:txPr><a:bodyPr${dondur ? ' rot="-5400000" vert="horz"' : ""}/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${boyut}" b="${kalin ? 1 : 0}"><a:solidFill><a:srgbClr val="${renk}"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="tr-TR"/></a:p></c:txPr>`

function strCache(degerler: string[]) {
  return `<c:strCache><c:ptCount val="${degerler.length}"/>${degerler.map((v, i) => `<c:pt idx="${i}"><c:v>${x(v)}</c:v></c:pt>`).join("")}</c:strCache>`
}

function numCache(degerler: (number | null)[]) {
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${degerler.length}"/>${degerler
    .map((v, i) => (v === null || v === undefined ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`))
    .join("")}</c:numCache>`
}

const dolgu = (renk: string) => `<c:spPr><a:solidFill><a:srgbClr val="${renk}"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr>`

function grafikXml(g: GrafikTanim): string {
  const yatay = g.tur === "yatay"
  const seriler = g.seriler
    .map((s, i) => {
      const noktalar = (s.noktaRenkleri ?? [])
        .map((r, j) => `<c:dPt><c:idx val="${j}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/>${dolgu(r)}</c:dPt>`)
        .join("")
      const etiket = g.degerEtiketi
        ? `<c:dLbls>${metinOzellik(900, true)}<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
        : ""
      return (
        `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>` +
        `<c:tx><c:strRef><c:f>${x(s.adRef)}</c:f>${strCache([s.ad])}</c:strRef></c:tx>` +
        dolgu(s.renk ?? "257DE0") +
        `<c:invertIfNegative val="0"/>${noktalar}${etiket}` +
        `<c:cat><c:strRef><c:f>${x(g.kategoriRef)}</c:f>${strCache(g.kategoriler)}</c:strRef></c:cat>` +
        `<c:val><c:numRef><c:f>${x(s.degerRef)}</c:f>${numCache(s.degerler)}</c:numRef></c:val>` +
        `</c:ser>`
      )
    })
    .join("")

  const lejant = g.seriler.length > 1 ? `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${metinOzellik(1000)}</c:legend>` : ""

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:lang val="tr-TR"/><c:roundedCorners val="0"/>` +
    `<c:chart>` +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400" b="1"/></a:pPr><a:r><a:rPr lang="tr-TR" sz="1400" b="1"><a:solidFill><a:srgbClr val="111827"/></a:solidFill></a:rPr><a:t>${x(g.baslik)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:autoTitleDeleted val="0"/>` +
    `<c:plotArea><c:layout/>` +
    `<c:barChart><c:barDir val="${yatay ? "bar" : "col"}"/><c:grouping val="${g.tur === "yigilmis" ? "stacked" : "clustered"}"/><c:varyColors val="0"/>` +
    seriler +
    `<c:gapWidth val="${g.tur === "yigilmis" ? 40 : 60}"/>${g.tur === "yigilmis" ? '<c:overlap val="100"/>' : ""}` +
    `<c:axId val="50010001"/><c:axId val="50010002"/></c:barChart>` +
    `<c:catAx><c:axId val="50010001"/><c:scaling><c:orientation val="${yatay ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/>` +
    `<c:axPos val="${yatay ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` +
    `<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="9CA3AF"/></a:solidFill></a:ln></c:spPr>` +
    metinOzellik(900, false, "374151", Boolean(g.etiketDondur)) +
    `<c:crossAx val="50010002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:tickLblSkip val="1"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
    `<c:valAx><c:axId val="50010002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>` +
    `<c:axPos val="${yatay ? "b" : "l"}"/>` +
    `<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
    `<c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` +
    `<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>` +
    metinOzellik(900, false, "6B7280") +
    `<c:crossAx val="50010001"/><c:crosses val="${yatay ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>` +
    `</c:plotArea>` +
    lejant +
    `<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>` +
    `</c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr>` +
    `</c:chartSpace>`
  )
}

function cizimXml(grafikler: GrafikTanim[]): string {
  const capa = (g: GrafikTanim, i: number) =>
    `<xdr:twoCellAnchor editAs="oneCell">` +
    `<xdr:from><xdr:col>${g.konum.c1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${g.konum.r1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
    `<xdr:to><xdr:col>${g.konum.c2}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${g.konum.r2}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
    `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Grafik ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
    `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${i + 1}"/></a:graphicData></a:graphic>` +
    `</xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    grafikler.map(capa).join("") +
    `</xdr:wsDr>`
  )
}

const ILISKI_NS = "http://schemas.openxmlformats.org/package/2006/relationships"

/** `sayfaDosyasi`: grafiklerin yerleşeceği sayfa, ör. "xl/worksheets/sheet1.xml" */
export async function grafikleriEkle(xlsx: ArrayBuffer, sayfaDosyasi: string, grafikler: GrafikTanim[]): Promise<Blob> {
  const zip = await JSZip.loadAsync(xlsx)

  grafikler.forEach((g, i) => zip.file(`xl/charts/chart${i + 1}.xml`, grafikXml(g)))
  zip.file("xl/drawings/drawing1.xml", cizimXml(grafikler))
  zip.file(
    "xl/drawings/_rels/drawing1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ILISKI_NS}">` +
      grafikler
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${i + 1}.xml"/>`)
        .join("") +
      `</Relationships>`
  )

  // Sayfa → çizim ilişkisi
  const ad = sayfaDosyasi.split("/").pop()!
  const relYolu = `xl/worksheets/_rels/${ad}.rels`
  const cizimIliski = `<Relationship Id="rIdGrafik1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>`
  const mevcutRel = await zip.file(relYolu)?.async("string")
  zip.file(
    relYolu,
    mevcutRel
      ? mevcutRel.replace("</Relationships>", `${cizimIliski}</Relationships>`)
      : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ILISKI_NS}">${cizimIliski}</Relationships>`
  )

  let sayfa = (await zip.file(sayfaDosyasi)!.async("string"))
  if (!/<worksheet[^>]*xmlns:r=/.test(sayfa)) {
    sayfa = sayfa.replace("<worksheet ", '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ')
  }
  // <drawing> öğesi şemaya göre legacyDrawing / tableParts / extLst'ten önce gelmeli
  const cizimEtiketi = `<drawing r:id="rIdGrafik1"/>`
  const sonraki = sayfa.search(/<(legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)[\s>/]/)
  sayfa = sonraki >= 0 ? sayfa.slice(0, sonraki) + cizimEtiketi + sayfa.slice(sonraki) : sayfa.replace("</worksheet>", `${cizimEtiketi}</worksheet>`)
  zip.file(sayfaDosyasi, sayfa)

  // İçerik türleri
  let tipler = await zip.file("[Content_Types].xml")!.async("string")
  const ekler =
    `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` +
    grafikler.map((_, i) => `<Override PartName="/xl/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join("")
  tipler = tipler.replace("</Types>", `${ekler}</Types>`)
  zip.file("[Content_Types].xml", tipler)

  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  })
}
