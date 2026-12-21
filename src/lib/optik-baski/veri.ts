/**
 * Başvuru kaydından form alanlarına basılacak değerleri üretir (saf fonksiyonlar).
 */
import type { BaskiBasvurusu, VeriAnahtari } from "./tipler"

export const trBuyuk = (s: string) => (s || "").toLocaleUpperCase("tr-TR")

const bosluklariTopla = (s: string) => (s || "").replace(/\s+/g, " ").trim()

/** Tek alandaki ad soyadı ayırır: son kelime soyad, kalanı ad. */
export function adSoyadAyir(adSoyad: string): { ad: string; soyad: string } {
  const kelimeler = bosluklariTopla(adSoyad).split(" ").filter(Boolean)
  if (kelimeler.length <= 1) return { ad: kelimeler[0] ?? "", soyad: "" }
  return { ad: kelimeler.slice(0, -1).join(" "), soyad: kelimeler[kelimeler.length - 1]! }
}

/** "4. Sınıf" → "4"; tanınmazsa "" */
export function sinifNo(sinif: string): string {
  const m = /(\d{1,2})/.exec(sinif || "")
  return m ? String(Number(m[1])) : ""
}

export const yalnizRakam = (s: string | null | undefined) => (s || "").replace(/\D/g, "")

/** Cep telefonunu 10 haneye indirir (başındaki 0 / 90 atılır). */
export function telefon10(tel: string | null | undefined): string {
  let d = yalnizRakam(tel)
  if (d.length === 12 && d.startsWith("90")) d = d.slice(2)
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1)
  return d.length === 10 ? d : ""
}

/** "Rize - Merkez - Okul Adı" → il, ilçe, okul adı */
export function okulBilgisi(okul: string): { il: string; ilce: string; ad: string } {
  const p = (okul || "").split(" - ").map((x) => x.trim())
  if (p.length >= 3) return { il: p[0]!, ilce: p[1]!, ad: p.slice(2).join(" - ") }
  return { il: "", ilce: "", ad: bosluklariTopla(okul) }
}

export const subeTemiz = (sube: string | null | undefined) => {
  const s = bosluklariTopla(sube || "")
  return !s || s === "Belirtilmedi" ? "" : trBuyuk(s)
}

export const oturumAnahtari = (b: Pick<BaskiBasvurusu, "sinavGunu" | "oturum">) =>
  `${b.sinavGunu || ""}|${b.oturum || ""}`

export function oturumEtiketi(anahtar: string): string {
  const [gun, oturum] = anahtar.split("|")
  const g = gun && gun !== "Belirtilmedi" ? gun.replace(" - ", " ") : ""
  if (!g) return "Oturum belirtilmemiş"
  return oturum ? `${g} · ${oturum}` : g
}

export type SinavBilgisi = {
  sinavNo?: string
  kitapcik?: string
  salon?: string
  sira?: string
  kurumKodu?: string
}

/** Bir başvurunun tüm veri anahtarları için değerleri */
export function ogrenciDegerleri(b: BaskiBasvurusu, sinav: SinavBilgisi = {}): Record<VeriAnahtari, string> {
  const { ad, soyad } = adSoyadAyir(b.ogrenciAdSoyad)
  const okul = okulBilgisi(b.okul)
  const sinif = sinifNo(b.ogrenciSinifi)
  const sube = subeTemiz(b.ogrenciSube)
  // Anne telefonu esas; yoksa ya da geçersizse baba telefonu
  const tel = telefon10(b.anneCepTel) || telefon10(b.babaCepTel)
  return {
    ad: trBuyuk(ad),
    soyad: trBuyuk(soyad),
    adSoyad: trBuyuk([ad, soyad].filter(Boolean).join(" ")),
    soyadAd: trBuyuk([soyad, ad].filter(Boolean).join(" ")),
    tc: yalnizRakam(b.ogrenciTc),
    sinif,
    sube,
    sinifSube: sinif ? (sube ? `${sinif} / ${sube}` : `${sinif}. Sınıf`) : "",
    okul: okul.ad,
    ilce: okul.ilce,
    il: okul.il,
    ilceIl: [okul.ilce, okul.il].filter(Boolean).join(" / "),
    veliTel: tel,
    oturum: b.sinavGunu && b.sinavGunu !== "Belirtilmedi" ? oturumEtiketi(oturumAnahtari(b)) : "",
    sinavNo: sinav.sinavNo ?? "",
    kitapcik: sinav.kitapcik ?? "",
    salon: sinav.salon ?? "",
    sira: sinav.sira ?? "",
    salonSira: sinav.salon ? `${sinav.salon}${sinav.sira ? ` / ${sinav.sira}` : ""}` : "",
    kurumKodu: yalnizRakam(sinav.kurumKodu),
    cinsiyet: "",
  }
}
