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
const ALT_RENK = rgb(0.22, 0.25, 0.3)
const VURGU_ZEMIN = rgb(0.91, 0.94, 0.99)
const CIZGI = rgb(0.8, 0.83, 0.87)

type Sutun = { baslik: string; en: number }

/** Metni sütuna sığdırır: önce yazıyı küçültür (en az `enAz` punto), yine sığmazsa sonunu keser. Satır kaymaz. */
function sigdir(font: PDFFont, metin: string, punto: number, en: number, enAz = punto): { metin: string; punto: number } {
  const w = font.widthOfTextAtSize(metin, punto)
  if (w <= en) return { metin, punto }
  const kucuk = Math.max(enAz, Math.floor(((punto * en) / w) * 10) / 10)
  if (font.widthOfTextAtSize(metin, kucuk) <= en) return { metin, punto: kucuk }
  let m = metin
  while (m && font.widthOfTextAtSize(`${m}…`, kucuk) > en) m = m.slice(0, -1)
  return { metin: `${m.trimEnd()}…`, punto: kucuk }
}

/** "1. Kat", "1. kat", "Kat 1", "1" → "Kat: 1"; "Zemin kat" → "Kat: Zemin" */
export function katEtiketi(kat: string | null | undefined): string {
  const k = (kat ?? "").trim()
  if (!k) return ""
  const sade = k.replace(/\bkat\b/giu, "").replace(/[.:]/g, " ").replace(/\s+/g, " ").trim()
  return `Kat: ${sade || k}`
}

/** "A Blok - Ortaokul · Derslik 1" + "1. Kat" → "A Blok - Ortaokul - Kat: 1 - Derslik 1" */
export function derslikBasligi(ad: string, kat: string | null | undefined): string {
  const parcalar = ad.split(" · ")
  const derslik = parcalar.pop()!
  return [...parcalar, katEtiketi(kat), derslik].filter(Boolean).join(" - ")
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

  /** Yazıyı en fazla `en` genişliğe sığdırarak yazar */
  const yaz = (s: PDFPage, metin: string, x: number, y: number, punto: number, renk = SIYAH, en = EN - 2 * KENAR, enAz = punto * 0.6) => {
    const f = sigdir(font, metin, punto, en, enAz)
    s.drawText(f.metin, { x, y, size: f.punto, font, color: renk })
  }

  /**
   * Başlık + tablo. Satır yüksekliği sayfaya göre ayarlanır (en çok `satirBoyEnCok`):
   * az öğrencili listede yazılar büyür; sığmazsa yeni sayfada başlık yinelenir.
   * `tekSayfa`: liste ne kadar uzun olursa olsun satırlar küçülerek tek sayfaya sığar.
   */
  const tablo = (o: {
    baslik: string
    alt: string[]
    /** Alt başlıkların altında renkli kutuda büyük yazı (ör. gözetmenler) */
    vurgu?: string
    sutunlar: Sutun[]
    satirlar: string[][]
    satirBoyEnAz: number
    satirBoyEnCok: number
    /** Satır yüksekliğine göre yazı boyu oranı */
    puntoOrani: number
    puntoEnCok: number
    tekSayfa?: boolean
    dip?: string[]
  }) => {
    const BASLIK = 26
    const ALT = 14
    const SUTUN_BASLIGI = 11
    const VURGU = 34
    const ust = BASLIK + 10 + o.alt.length * (ALT + 7) + (o.vurgu ? VURGU + 10 : 0) + 12 + SUTUN_BASLIGI + 14
    const kullanilir = BOY - 2 * KENAR - ust - (o.dip ? 60 : 16)
    const n = Math.max(1, o.satirlar.length)
    const satirBoy = o.tekSayfa
      ? Math.min(o.satirBoyEnCok, kullanilir / n)
      : Math.max(o.satirBoyEnAz, Math.min(o.satirBoyEnCok, kullanilir / n))
    const punto = Math.min(o.puntoEnCok, satirBoy * o.puntoOrani)
    const adet = o.tekSayfa ? n : Math.max(1, Math.floor(kullanilir / satirBoy))
    const sayfaSayisi = Math.max(1, Math.ceil(o.satirlar.length / adet))
    for (let i = 0; i < sayfaSayisi; i++) {
      const s = doc.addPage([EN, BOY])
      let y = BOY - KENAR - BASLIK * 0.8
      yaz(s, o.baslik, KENAR, y, BASLIK, SIYAH, EN - 2 * KENAR, 16)
      y -= 10
      for (const a of o.alt) {
        y -= ALT + 7
        yaz(s, a, KENAR, y, ALT, ALT_RENK)
      }
      if (o.vurgu) {
        y -= VURGU + 10
        s.drawRectangle({ x: KENAR, y, width: EN - 2 * KENAR, height: VURGU, color: VURGU_ZEMIN })
        yaz(s, o.vurgu, KENAR + 10, y + VURGU / 2 - 18 * 0.36, 18, SIYAH, EN - 2 * KENAR - 20, 11)
      }
      y -= 12
      const ciz = (hucre: string[], boy: number, pt: number, renk = SIYAH) => {
        let x = KENAR
        o.sutunlar.forEach((c, k) => {
          if (hucre[k]) yaz(s, hucre[k], x + 4, y - boy / 2 - pt * 0.36, pt, renk, c.en - 8, Math.min(pt, 7))
          x += c.en
        })
        y -= boy
        s.drawLine({ start: { x: KENAR, y }, end: { x: EN - KENAR, y }, thickness: 0.6, color: CIZGI })
      }
      ciz(o.sutunlar.map((c) => c.baslik), SUTUN_BASLIGI + 12, SUTUN_BASLIGI, ALT_RENK)
      for (const satir of o.satirlar.slice(i * adet, (i + 1) * adet)) ciz(satir, satirBoy, punto)
      if (o.dip && i === sayfaSayisi - 1) o.dip.forEach((d, k) => yaz(s, d, KENAR + k * 262, KENAR + 30, 12, SIYAH, 255))
      if (sayfaSayisi > 1) yaz(s, `${i + 1} / ${sayfaSayisi}`, EN - KENAR - 34, KENAR - 8, 11, ALT_RENK)
    }
  }

  const ortak = `Bursluluk Sınavı · ${p.oturum}`
  if (p.tur === "genel") {
    const satirlar = p.salonlar
      .flatMap((s) => s.ogrenciler.map((o) => ({ o, s })))
      .sort((a, b) => a.o.adSoyad.localeCompare(b.o.adSoyad, "tr"))
      .map(({ o, s }) => [o.adSoyad, o.sinif, derslikBasligi(s.ad, s.kat), String(o.sira)])
    tablo({
      baslik: "Öğrenci Derslik Listesi",
      alt: [ortak],
      sutunlar: [{ baslik: "Ad Soyad", en: 245 }, { baslik: "Sınıf", en: 40 }, { baslik: "Derslik", en: 200 }, { baslik: "Sıra", en: 38 }],
      satirlar,
      satirBoyEnAz: 21,
      satirBoyEnCok: 21,
      puntoOrani: 0.55,
      puntoEnCok: 11.5,
    })
  } else {
    for (const s of p.salonlar.filter((x) => x.ogrenciler.length)) {
      const sirali = [...s.ogrenciler].sort((a, b) => a.sira - b.sira)
      const yoklama = p.tur === "yoklama"
      tablo({
        baslik: derslikBasligi(s.ad, s.kat),
        alt: [
          ortak,
          `${s.ogrenciler.length} öğrenci`,
        ],
        vurgu: s.gozetmenler.length ? `${s.gozetmenler.length > 1 ? "Gözetmenler" : "Gözetmen"}: ${s.gozetmenler.map((g) => g.ad).join(", ")}` : undefined,
        sutunlar: yoklama
          ? [{ baslik: "Sıra", en: 34 }, { baslik: "Ad Soyad", en: 205 }, { baslik: "Sınıf", en: 38 }, { baslik: "TC son 4", en: 56 }, { baslik: "Okulu", en: 105 }, { baslik: "İmza", en: 85 }]
          : [{ baslik: "Sıra", en: 52 }, { baslik: "Ad Soyad", en: 415 }, { baslik: "Sınıf", en: 56 }],
        satirlar: sirali.map((o) => (yoklama ? [String(o.sira), o.adSoyad, o.sinif, o.tcSon4, okulAdi(o.okul), ""] : [String(o.sira), o.adSoyad, o.sinif])),
        satirBoyEnAz: yoklama ? 24 : 28,
        satirBoyEnCok: yoklama ? 30 : 46,
        puntoOrani: yoklama ? 0.55 : 0.62,
        puntoEnCok: yoklama ? 12 : 22,
        tekSayfa: true,
        dip: yoklama ? ["Gelen: ........   Gelmeyen: ........", "Gözetmen imzası: ............................"] : undefined,
      })
    }
  }
  return doc.save()
}
