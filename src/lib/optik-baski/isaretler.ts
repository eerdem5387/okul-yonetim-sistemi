/**
 * Şablon + değerler → sayfaya basılacak daireler ve yazılar (saf, mm cinsinden).
 */
import type { BaloncukAlani, Daire, OptikAlan, OptikSablon, VeriAnahtari, Yazi } from "./tipler"
import { trBuyuk } from "./veri"

/** Formda olmayan Türkçe harf için yedek */
const YEDEK_HARF: Record<string, string> = { Ç: "C", Ğ: "G", İ: "I", I: "İ", Ö: "O", Ş: "S", Ü: "U", Q: "K", W: "V", X: "KS" }

/** Dolgu, baloncuk çapının bu oranı kadar */
export const DOLGU_ORANI = 0.78

export type AlanSonucu = { daireler: Daire[]; yazilar: Yazi[]; uyarilar: string[] }

/** Değeri alanın karakter dizisine çevirir: büyük harf, yedek harf, yaslama, kesme. */
export function kodlanacakDizi(alan: BaloncukAlani, deger: string): { karakterler: string[]; uyarilar: string[] } {
  const uyarilar: string[] = []
  const kume = new Set(Array.from(alan.secenekler))
  const harfler: string[] = []
  const kodlanamayan = new Set<string>()
  for (const ch of Array.from(trBuyuk(deger))) {
    if (ch === " ") {
      harfler.push(" ")
      continue
    }
    if (kume.has(ch)) {
      harfler.push(ch)
      continue
    }
    const yedek = YEDEK_HARF[ch]
    if (yedek && Array.from(yedek).every((c) => kume.has(c))) {
      harfler.push(...Array.from(yedek))
      uyarilar.push(`${alan.etiket}: "${ch}" formda yok, "${yedek}" kodlandı`)
      continue
    }
    harfler.push(" ")
    kodlanamayan.add(ch)
  }
  if (kodlanamayan.size) {
    uyarilar.push(`${alan.etiket}: ${[...kodlanamayan].map((c) => `"${c}"`).join(", ")} kodlanamadı, boş bırakıldı`)
  }
  // baştaki/sondaki boşlukları at
  while (harfler[0] === " ") harfler.shift()
  while (harfler[harfler.length - 1] === " ") harfler.pop()

  let dizi = harfler
  if (dizi.length > alan.karakterSayisi) {
    uyarilar.push(`${alan.etiket}: ${dizi.length} karakter, alana ${alan.karakterSayisi} sığdı`)
    dizi = dizi.slice(0, alan.karakterSayisi)
  }
  if (alan.hizalama === "sag" && dizi.length < alan.karakterSayisi) {
    const dolgu = alan.sifirDoldur && kume.has("0") ? "0" : " "
    dizi = [...Array(alan.karakterSayisi - dizi.length).fill(dolgu), ...dizi]
  }
  return { karakterler: dizi, uyarilar }
}

export function baloncukMerkezi(alan: BaloncukAlani, karakter: number, secenek: number) {
  return {
    x: alan.ilk.x + alan.karakterAdim.x * karakter + alan.secenekAdim.x * secenek,
    y: alan.ilk.y + alan.karakterAdim.y * karakter + alan.secenekAdim.y * secenek,
  }
}

export function alanIcerigi(alan: OptikAlan, deger: string): AlanSonucu {
  if (!deger) return { daireler: [], yazilar: [], uyarilar: [] }
  if (alan.tur === "metin") {
    return {
      daireler: [],
      yazilar: [{ x: alan.konum.x, y: alan.konum.y, metin: deger, punto: alan.punto, genislikMm: alan.genislikMm }],
      uyarilar: [],
    }
  }
  const secenekler = Array.from(alan.secenekler)
  const { karakterler, uyarilar } = kodlanacakDizi(alan, deger)
  const r = (alan.capMm * DOLGU_ORANI) / 2
  const daireler: Daire[] = []
  karakterler.forEach((ch, i) => {
    const s = secenekler.indexOf(ch)
    if (s < 0) return
    daireler.push({ ...baloncukMerkezi(alan, i, s), r, alan: alan.id })
  })
  return { daireler, yazilar: [], uyarilar }
}

export type SayfaIcerigi = AlanSonucu

/** Bir öğrencinin bir şablondaki tüm açık alanları */
export function sayfaIcerigi(
  sablon: Pick<OptikSablon, "alanlar">,
  degerler: Record<VeriAnahtari, string>,
  kapali: ReadonlySet<string> = new Set()
): SayfaIcerigi {
  const sonuc: SayfaIcerigi = { daireler: [], yazilar: [], uyarilar: [] }
  for (const alan of sablon.alanlar) {
    if (kapali.has(alan.id)) continue
    const a = alanIcerigi(alan, degerler[alan.veri] ?? "")
    sonuc.daireler.push(...a.daireler)
    sonuc.yazilar.push(...a.yazilar)
    sonuc.uyarilar.push(...a.uyarilar)
  }
  return sonuc
}

/** Ayarda kapalı alanlar; ayarda kayıt yoksa şablonun varsayılanı */
export function kapaliAlanKumesi(sablon: Pick<OptikSablon, "anahtar" | "alanlar">, kapaliAlanlar: Record<string, string[]>) {
  const kayit = kapaliAlanlar[sablon.anahtar]
  if (kayit) return new Set(kayit)
  return new Set(sablon.alanlar.filter((a) => a.varsayilanKapali).map((a) => a.id))
}
