/**
 * Bursluluk derslik listeleri (tarayıcıda üretilir, A4 dikey).
 *  - kapi: derslik kapısına asılacak liste (kişisel veri: yalnızca ad ve sınıf)
 *  - yoklama: gözetmen imza listesi
 *  - genel: tüm öğrenciler, ada göre → derslik
 */
import fontkit from "@pdf-lib/fontkit"
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib"
import type { SinavSalonuDto } from "./tipler"

export type ListeTuru = "kapi" | "yoklama" | "genel"

const EN = 595.28
const BOY = 841.89
const KENAR = 36
const SIYAH = rgb(0.1, 0.12, 0.16)
const GRI = rgb(0.4, 0.44, 0.5)
const CIZGI = rgb(0.8, 0.83, 0.87)

type Sutun = { baslik: string; en: number }

function sigdir(font: PDFFont, metin: string, punto: number, en: number): string {
  if (font.widthOfTextAtSize(metin, punto) <= en) return metin
  let m = metin
  while (m && font.widthOfTextAtSize(`${m}…`, punto) > en) m = m.slice(0, -1)
  return `${m.trimEnd()}…`
}

/** "Trabzon - Ortahisar - X Ortaokulu" → "X Ortaokulu" */
const okulAdi = (okul: string) => okul.split(" - ").pop()!.trim()

export async function derslikListesiPdf(p: {
  tur: ListeTuru
  salonlar: SinavSalonuDto[]
  oturum: string
  fontBytes: ArrayBuffer
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(p.fontBytes)

  const yaz = (s: PDFPage, metin: string, x: number, y: number, punto: number, renk = SIYAH) => s.drawText(metin, { x, y, size: punto, font, color: renk })

  /** Başlık + tablo; satırlar sığmazsa yeni sayfada başlık yinelenir */
  const tablo = (o: { baslik: string; alt: string[]; sutunlar: Sutun[]; satirlar: string[][]; satirBoy: number; punto: number; dip?: string[] }) => {
    const kullanilir = BOY - 2 * KENAR - 60 - o.alt.length * 15 - o.satirBoy - (o.dip ? 70 : 20)
    const adet = Math.max(1, Math.floor(kullanilir / o.satirBoy))
    const sayfaSayisi = Math.max(1, Math.ceil(o.satirlar.length / adet))
    for (let i = 0; i < sayfaSayisi; i++) {
      const s = doc.addPage([EN, BOY])
      let y = BOY - KENAR - 20
      yaz(s, sigdir(font, o.baslik, 22, EN - 2 * KENAR), KENAR, y, 22)
      for (const a of o.alt) {
        y -= 17
        yaz(s, sigdir(font, a, 11, EN - 2 * KENAR), KENAR, y, 11, GRI)
      }
      y -= 14
      const ciz = (hucre: string[], punto: number, renk = SIYAH) => {
        let x = KENAR
        o.sutunlar.forEach((c, k) => {
          if (hucre[k]) yaz(s, sigdir(font, hucre[k], punto, c.en - 8), x + 4, y - o.satirBoy / 2 - punto * 0.36, punto, renk)
          x += c.en
        })
        y -= o.satirBoy
        s.drawLine({ start: { x: KENAR, y }, end: { x: EN - KENAR, y }, thickness: 0.6, color: CIZGI })
      }
      ciz(o.sutunlar.map((c) => c.baslik), 9, GRI)
      for (const satir of o.satirlar.slice(i * adet, (i + 1) * adet)) ciz(satir, o.punto)
      if (o.dip && i === sayfaSayisi - 1) o.dip.forEach((d, k) => yaz(s, d, KENAR + k * 260, KENAR + 30, 10))
      if (sayfaSayisi > 1) yaz(s, `${i + 1} / ${sayfaSayisi}`, EN - KENAR - 26, KENAR - 8, 9, GRI)
    }
  }

  const ortak = `Bursluluk Sınavı · ${p.oturum}`
  if (p.tur === "genel") {
    const satirlar = p.salonlar
      .flatMap((s) => s.ogrenciler.map((o) => ({ o, s })))
      .sort((a, b) => a.o.adSoyad.localeCompare(b.o.adSoyad, "tr"))
      .map(({ o, s }) => [o.adSoyad, o.sinif, [s.ad, s.kat].filter(Boolean).join(" · "), String(o.sira)])
    tablo({
      baslik: "Öğrenci Derslik Listesi",
      alt: [ortak],
      sutunlar: [{ baslik: "Ad Soyad", en: 235 }, { baslik: "Sınıf", en: 48 }, { baslik: "Derslik", en: 190 }, { baslik: "Sıra", en: 50 }],
      satirlar,
      satirBoy: 19,
      punto: 10,
    })
  } else {
    for (const s of p.salonlar.filter((x) => x.ogrenciler.length)) {
      const sirali = [...s.ogrenciler].sort((a, b) => a.sira - b.sira)
      const yoklama = p.tur === "yoklama"
      tablo({
        baslik: s.ad,
        alt: [
          ortak,
          [s.kat, `${s.ogrenciler.length} öğrenci`, yoklama && s.gozetmenler.length ? `Gözetmen: ${s.gozetmenler.map((g) => g.ad).join(", ")}` : ""].filter(Boolean).join(" · "),
        ],
        sutunlar: yoklama
          ? [{ baslik: "Sıra", en: 36 }, { baslik: "Ad Soyad", en: 165 }, { baslik: "Sınıf", en: 40 }, { baslik: "TC (son 4)", en: 58 }, { baslik: "Okulu", en: 134 }, { baslik: "İmza", en: 90 }]
          : [{ baslik: "Sıra", en: 60 }, { baslik: "Ad Soyad", en: 383 }, { baslik: "Sınıf", en: 80 }],
        satirlar: sirali.map((o) => (yoklama ? [String(o.sira), o.adSoyad, o.sinif, o.tcSon4, okulAdi(o.okul), ""] : [String(o.sira), o.adSoyad, o.sinif])),
        satirBoy: yoklama ? 24 : 26,
        punto: yoklama ? 9.5 : 13,
        dip: yoklama ? ["Gelen: ........   Gelmeyen: ........", "Gözetmen imzası: ............................"] : undefined,
      })
    }
  }
  return doc.save()
}
