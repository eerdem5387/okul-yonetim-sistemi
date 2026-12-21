/**
 * Okulda kullanılan optik formların hazır şablonları.
 * Konumlar 17.12.2026 tarihli 200 dpi taramalardan ölçüldü (zamanlama işaretleri ızgarası, eğiklik düzeltilmiş).
 * Yatay konumlar 21.12.2026'da yuvarlak merkezlerinden yeniden ölçüldü ve basılı Eyotek formlarıyla doğrulandı.
 * Gerçek baskıda kalan küçük kayma yazıcı profiliyle düzeltilir.
 */
import type { BaloncukAlani, MetinAlani, OptikSablon } from "./tipler"

export const HARFLER_29 = "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ"
const RAKAMLAR = "0123456789"

type HazirSablon = Omit<OptikSablon, "id" | "aktif" | "sistem">

const dikey = (
  id: string,
  etiket: string,
  veri: BaloncukAlani["veri"],
  x: number,
  y: number,
  karakterSayisi: number,
  secenekler: string,
  dx: number,
  dy: number,
  capMm: number,
  ek: Partial<BaloncukAlani> = {}
): BaloncukAlani => ({
  id,
  tur: "baloncuk",
  etiket,
  veri,
  ilk: { x, y },
  karakterAdim: { x: dx, y: 0 },
  secenekAdim: { x: 0, y: dy },
  karakterSayisi,
  secenekler,
  capMm,
  ...ek,
})

const yatay = (
  id: string,
  etiket: string,
  veri: BaloncukAlani["veri"],
  x: number,
  y: number,
  secenekler: string,
  adim: number,
  capMm: number,
  ek: Partial<BaloncukAlani> = {}
): BaloncukAlani => ({
  id,
  tur: "baloncuk",
  etiket,
  veri,
  ilk: { x, y },
  karakterAdim: { x: 0, y: 0 },
  secenekAdim: { x: adim, y: 0 },
  karakterSayisi: 1,
  secenekler,
  capMm,
  ...ek,
})

const metin = (
  id: string,
  etiket: string,
  veri: MetinAlani["veri"],
  x: number,
  y: number,
  genislikMm: number,
  punto = 10,
  ek: Partial<MetinAlani> = {}
): MetinAlani => ({ id, tur: "metin", etiket, veri, konum: { x, y }, genislikMm, punto, ...ek })

// Eyotek / Turtek: sütun adımı 4.242 mm, satır adımı 4.224 mm, baloncuk ~2.8 mm
const E_DX = 4.242
const E_DY = 4.224
const E_CAP = 2.8

export const EYOTEK_TURTEK_201: HazirSablon = {
  anahtar: "eyotek-turtek-201",
  ad: "Eyotek – İlköğretim Cevap Kağıdı (TURTEK-201)",
  aciklama: "1–8. sınıf. Ad 10, soyad 10 harf; sınıf 1–8, şube A–S; kitapçık A–D.",
  kagitGenislikMm: 210,
  kagitYukseklikMm: 297,
  taramaUrl: "/optik-formlar/eyotek-turtek-201.jpg",
  taramaEgimi: -0.00237,
  alanlar: [
    dikey("ad", "Adı", "ad", 17.19, 23.8, 10, HARFLER_29, E_DX, E_DY, E_CAP),
    dikey("soyad", "Soyadı", "soyad", 17.18, 163.19, 10, HARFLER_29, E_DX, E_DY, E_CAP),
    dikey("tc", "TC kimlik no", "tc", 63.77, 78.71, 11, RAKAMLAR, E_DX, E_DY, E_CAP),
    dikey("ogrenciNo", "Öğrenci no (sınav no)", "sinavNo", 89.23, 23.8, 5, RAKAMLAR, E_DX, E_DY, E_CAP, {
      hizalama: "sag",
      sifirDoldur: true,
    }),
    dikey("sinifKodu", "Sınıf kodu (kurum kodu)", "kurumKodu", 63.77, 23.8, 5, RAKAMLAR, E_DX, E_DY, E_CAP, {
      varsayilanKapali: true,
    }),
    dikey("sinif", "Sınıf", "sinif", 63.81, 196.98, 1, "12345678", 0, E_DY, E_CAP),
    dikey("sube", "Şube", "sube", 68.00, 196.98, 1, "ABCÇDEFGHIİJKLMNOÖPRS", 0, E_DY, E_CAP),
    yatay("kitapcik", "Kitapçık türü", "kitapcik", 118.83, 66.04, "ABCD", E_DX, E_CAP),
    dikey("cinsiyet", "Cinsiyet", "cinsiyet", 156.99, 61.81, 1, "KE", 0, E_DY, E_CAP, { varsayilanKapali: true }),
    dikey("telefon", "Telefon (anne, yoksa baba)", "veliTel", 67.98, 133.62, 10, RAKAMLAR, E_DX, E_DY, E_CAP),
    metin("yaziAdSoyad", "Yazı: Adı - Soyadı", "adSoyad", 139.17, 43.69, 62),
    metin("yaziSinif", "Yazı: Sınıfı", "sinifSube", 139.17, 48.77, 62),
  ],
}

// Özdebir LGS: sütun adımı 4.242 mm, satır adımı 4.231 mm, baloncuk ~3.1 mm
const O_DX = 4.242
const O_DY = 4.231
const O_CAP = 3.1

export const OZDEBIR_LGS_5_8: HazirSablon = {
  anahtar: "ozdebir-lgs-5-8",
  ad: "Özdebir – 5-6-7-8. Sınıf (LGS) Cevap Kağıdı",
  aciklama: "5–8. sınıf. Soyadı-Adı tek alan (22 kutu, arada bir boşluk); şube A–Z; kitapçık A/B.",
  kagitGenislikMm: 210,
  kagitYukseklikMm: 297,
  taramaUrl: "/optik-formlar/ozdebir-lgs-5-8.jpg",
  taramaEgimi: -0.0016,
  alanlar: [
    dikey("soyadAd", "Soyadı-Adı", "soyadAd", 115.55, 38.7, 22, HARFLER_29, O_DX, O_DY, O_CAP),
    dikey("tc", "TC kimlik no", "tc", 18.18, 178.31, 11, RAKAMLAR, O_DX, O_DY, O_CAP),
    dikey("ogrenciNo", "Öğrenci no (sınav no)", "sinavNo", 52.06, 123.31, 5, RAKAMLAR, O_DX, O_DY, O_CAP, {
      hizalama: "sag",
      sifirDoldur: true,
    }),
    dikey("kurumKodu", "MEB / Kurum kodu", "kurumKodu", 18.16, 123.31, 8, RAKAMLAR, O_DX, O_DY, O_CAP),
    dikey("sinif", "Sınıf", "sinif", 98.72, 34.47, 1, "5678", 0, O_DY, O_CAP),
    dikey("sube", "Şube", "sube", 107.17, 34.47, 1, "ABCÇDEFGHIİJKLMNOÖPRSŞTUÜVYZ", 0, O_DY, O_CAP),
    yatay("kitapcik", "Kitapçık türü", "kitapcik", 51.69, 97.93, "AB", 8.89, O_CAP),
    yatay("cinsiyet", "Cinsiyet", "cinsiyet", 52.10, 106.39, "KE", 8.89, O_CAP, { varsayilanKapali: true }),
    metin("yaziAd", "Yazı: Adı", "ad", 33.73, 44.83, 57),
    metin("yaziSoyad", "Yazı: Soyadı", "soyad", 33.74, 51.94, 57),
    metin("yaziKurum", "Yazı: Sınava girdiği kurum", "okul", 46.45, 58.67, 44.5, 8),
    metin("yaziSinifSube", "Yazı: Sınıf/Şube", "sinifSube", 33.76, 65.91, 57),
    metin("yaziIlceIl", "Yazı: İlçe / İl", "ilceIl", 33.77, 73.15, 57),
  ],
}

export const HAZIR_SABLONLAR: HazirSablon[] = [EYOTEK_TURTEK_201, OZDEBIR_LGS_5_8]

/** İlk açılışta önerilen sınıf → form eşlemesi */
export const ONERILEN_SINIF_SABLON: Record<string, string | null> = {
  "1": EYOTEK_TURTEK_201.anahtar,
  "2": EYOTEK_TURTEK_201.anahtar,
  "3": EYOTEK_TURTEK_201.anahtar,
  "4": EYOTEK_TURTEK_201.anahtar,
  "5": OZDEBIR_LGS_5_8.anahtar,
  "6": OZDEBIR_LGS_5_8.anahtar,
  "7": OZDEBIR_LGS_5_8.anahtar,
  "8": OZDEBIR_LGS_5_8.anahtar,
}
