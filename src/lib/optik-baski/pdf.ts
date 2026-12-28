/**
 * Baskı PDF'i (tarayıcıda üretilir). Sayfa tam kağıt boyutunda; konumlar mm → pt.
 * Yazıcı profili (kaydırma/ölçek) tüm sayfaya tek dönüşüm olarak uygulanır.
 */
import fontkit from "@pdf-lib/fontkit"
import {
  PDFDocument,
  PDFFont,
  PDFImage,
  PDFPage,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from "pdf-lib"
import type { Daire, OptikSablon, YaziciProfili, Yazi } from "./tipler"

const PT = 72 / 25.4

export type PdfSayfasi = { sablon: Pick<OptikSablon, "anahtar" | "kagitGenislikMm" | "kagitYukseklikMm" | "taramaUrl" | "taramaEgimi">; daireler: Daire[]; yazilar: Yazi[] }

export type PdfSecenekleri = {
  profil: YaziciProfili
  /** Boş formun taraması arka plana basılsın (düz kağıda deneme) */
  arkaPlan?: boolean
  fontBytes: ArrayBuffer
  taramaGetir?: (url: string) => Promise<ArrayBuffer>
}

/** Profilin sayfaya uyguladığı dönüşüm (pt; PDF ekseninde y aşağıdan yukarı) */
export function profilMatrisi(hMm: number, p: YaziciProfili): [number, number, number, number, number, number] {
  // Kağıt çekilirken yana kayıyorsa hata aşağı indikçe büyür: yatay düzeltme üstte 0, altta altKaydirmaMm
  const alt = p.altKaydirmaMm || 0
  return [p.olcekX, 0, -alt / hMm, p.olcekY, (p.kaydirmaXMm + alt) * PT, (hMm * (1 - p.olcekY) - p.kaydirmaYMm) * PT]
}

function profilUygula(page: PDFPage, hMm: number, p: YaziciProfili) {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...profilMatrisi(hMm, p)))
}

function yaziCiz(page: PDFPage, font: PDFFont, hMm: number, y: Yazi) {
  let boyut = y.punto
  const sinir = y.genislikMm * PT
  const w = font.widthOfTextAtSize(y.metin, boyut)
  if (w > sinir) boyut = Math.max(5, (boyut * sinir) / w)
  page.drawText(y.metin, { x: y.x * PT, y: (hMm - y.y) * PT, size: boyut, font, color: rgb(0, 0, 0) })
}

function daireCiz(page: PDFPage, hMm: number, d: Daire) {
  page.drawEllipse({ x: d.x * PT, y: (hMm - d.y) * PT, xScale: d.r * PT, yScale: d.r * PT, color: rgb(0, 0, 0) })
}

export async function baskiPdfOlustur(sayfalar: PdfSayfasi[], s: PdfSecenekleri): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(s.fontBytes)
  const taramalar = new Map<string, PDFImage>()

  for (const sayfa of sayfalar) {
    const { kagitGenislikMm: wMm, kagitYukseklikMm: hMm, taramaUrl } = sayfa.sablon
    const page = doc.addPage([wMm * PT, hMm * PT])
    profilUygula(page, hMm, s.profil)

    if (s.arkaPlan && taramaUrl && s.taramaGetir) {
      let img = taramalar.get(taramaUrl)
      if (!img) {
        const bytes = await s.taramaGetir(taramaUrl)
        img = /\.png($|\?)/i.test(taramaUrl) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
        taramalar.set(taramaUrl, img)
      }
      // taramadaki eğikliği düzelt: x' = x - e·y (y yukarıdan)
      const e = sayfa.sablon.taramaEgimi ?? 0
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(1, 0, e, 1, -e * hMm * PT, 0))
      page.drawImage(img, { x: 0, y: 0, width: wMm * PT, height: hMm * PT, opacity: 0.85 })
      page.pushOperators(popGraphicsState())
    }

    for (const d of sayfa.daireler) daireCiz(page, hMm, d)
    for (const y of sayfa.yazilar) yaziCiz(page, font, hMm, y)
    page.pushOperators(popGraphicsState())
  }
  return doc.save()
}

/** Kalibrasyon sayfası: bilinen konumlarda artı işaretleri ve cetveller */
export async function kalibrasyonPdfOlustur(profil: YaziciProfili, fontBytes: ArrayBuffer, wMm = 210, hMm = 297) {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(fontBytes)
  const page = doc.addPage([wMm * PT, hMm * PT])
  profilUygula(page, hMm, profil)
  const siyah = rgb(0, 0, 0)
  const cizgi = (x1: number, y1: number, x2: number, y2: number, t = 0.5) =>
    page.drawLine({ start: { x: x1 * PT, y: (hMm - y1) * PT }, end: { x: x2 * PT, y: (hMm - y2) * PT }, thickness: t, color: siyah })
  const yaz = (x: number, y: number, m: string, size = 9) =>
    page.drawText(m, { x: x * PT, y: (hMm - y) * PT, size, font, color: siyah })

  const noktalar: [number, number][] = [
    [20, 20],
    [wMm - 20, 20],
    [20, hMm - 20],
    [wMm - 20, hMm - 20],
    [wMm / 2, hMm / 2],
  ]
  for (const [x, y] of noktalar) {
    cizgi(x - 6, y, x + 6, y)
    cizgi(x, y - 6, x, y + 6)
    page.drawCircle({ x: x * PT, y: (hMm - y) * PT, size: 1.2 * PT, borderColor: siyah, borderWidth: 0.4 })
    yaz(x + 2, y - 2, `(${x}, ${y}) mm`, 7)
  }
  // 100 mm yatay ve 150 mm dikey cetvel
  cizgi(55, 60, 155, 60, 0.6)
  for (let i = 0; i <= 100; i++) cizgi(55 + i, 60, 55 + i, 60 - (i % 10 === 0 ? 4 : i % 5 === 0 ? 2.5 : 1.5), 0.3)
  yaz(55, 66, "Bu çizgi tam 100 mm olmalı (55 → 155 mm)", 8)
  cizgi(40, 80, 40, 230, 0.6)
  for (let i = 0; i <= 150; i++) cizgi(40, 80 + i, 40 + (i % 10 === 0 ? 4 : i % 5 === 0 ? 2.5 : 1.5), 80 + i, 0.3)
  yaz(30, 240, "Sol cetvel tam 150 mm olmalı (80 → 230 mm)", 8)

  const satirlar = [
    "OPTİK FORM YAZICI KALİBRASYON SAYFASI",
    "",
    "1. Bu sayfayı düz A4 kağıda, yazdırma ölçeği %100 (Gerçek boyut) ile basın.",
    "   'Sayfaya sığdır' kapalı olmalı.",
    "2. Sol üstteki artının merkezinin kağıdın SOL kenarına uzaklığını ölçün.",
    "   20 mm olmalı. Örn. 21,5 mm ise yatay kaydırma = -1,5 mm.",
    "3. Aynı artının kağıdın ÜST kenarına uzaklığını ölçün. 20 mm olmalı.",
    "   Örn. 19 mm ise dikey kaydırma = +1 mm.",
    "4. Cetveller 100 / 150 mm değilse ölçek düzeltmesi gerekir",
    "   (ör. 99,5 mm → yatay ölçek 1,005).",
    "5. Sol üst ve sol alt artının SOL kenara uzaklığı farklıysa kağıt kayarak çekiliyordur.",
    "   Alttaki 1 mm daha soldaysa 'alt kısım kaydırması' = +1,2 mm.",
    "6. Değerleri yazıcı profiline girip bu sayfayı tekrar basın.",
    "",
    `Profil: ${profil.ad}  ·  kaydırma ${profil.kaydirmaXMm} / ${profil.kaydirmaYMm} mm  ·  ölçek ${profil.olcekX} / ${profil.olcekY}  ·  alt ${profil.altKaydirmaMm || 0} mm`,
  ]
  satirlar.forEach((m, i) => yaz(55, 162 + i * 5.5, m, i === 0 ? 11 : 9))
  page.pushOperators(popGraphicsState())
  return doc.save()
}
