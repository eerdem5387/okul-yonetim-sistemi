/**
 * Optik forma öğrenci bilgisi basma — ortak tipler.
 * Tüm konumlar milimetre; sayfanın (A4) sol üst köşesine göre, y aşağı doğru artar.
 */

export type Nokta = { x: number; y: number }

/** Bir alana basılacak öğrenci / sınav bilgisi */
export type VeriAnahtari =
  | "ad"
  | "soyad"
  | "adSoyad"
  | "soyadAd"
  | "tc"
  | "sinif"
  | "sube"
  | "sinifSube"
  | "okul"
  | "ilce"
  | "il"
  | "ilceIl"
  | "veliTel"
  | "oturum"
  | "sinavNo"
  | "kitapcik"
  | "salon"
  | "sira"
  | "salonSira"
  | "kurumKodu"
  | "cinsiyet"

export const VERI_ETIKETI: Record<VeriAnahtari, string> = {
  ad: "Ad",
  soyad: "Soyad",
  adSoyad: "Ad Soyad",
  soyadAd: "Soyad Ad",
  tc: "TC kimlik no",
  sinif: "Sınıf",
  sube: "Şube",
  sinifSube: "Sınıf / Şube",
  okul: "Okul",
  ilce: "İlçe",
  il: "İl",
  ilceIl: "İlçe / İl",
  veliTel: "Veli telefonu",
  oturum: "Sınav oturumu",
  sinavNo: "Sınav numarası",
  kitapcik: "Kitapçık türü",
  salon: "Salon",
  sira: "Sıra",
  salonSira: "Salon / Sıra",
  kurumKodu: "Kurum kodu",
  cinsiyet: "Cinsiyet",
}

/** Baloncuk (kodlama) alanı: karakterler bir eksende, seçenekler diğer eksende dizilir. */
export type BaloncukAlani = {
  id: string
  tur: "baloncuk"
  etiket: string
  veri: VeriAnahtari
  /** 1. karakterin 1. seçeneğinin merkezi */
  ilk: Nokta
  /** Bir sonraki karaktere geçiş (genelde sağa) */
  karakterAdim: Nokta
  /** Bir sonraki seçeneğe geçiş (genelde aşağı) */
  secenekAdim: Nokta
  karakterSayisi: number
  /** Her karakter bir seçenek: "0123456789", "ABCÇDEFGĞ…", "KE" (kız/erkek) */
  secenekler: string
  /** Baloncuğun çapı */
  capMm: number
  /** Değer alandan kısaysa nereye yaslansın (öğrenci no gibi sayılar için "sag") */
  hizalama?: "sol" | "sag"
  /** Sağa yaslanan sayıların başını 0 ile doldur */
  sifirDoldur?: boolean
  /** Baskı ayarında ilk açılışta kapalı gelsin (ör. veride olmayan cinsiyet) */
  varsayilanKapali?: boolean
}

/** Elle doldurulan satıra düz metin */
export type MetinAlani = {
  id: string
  tur: "metin"
  etiket: string
  veri: VeriAnahtari
  /** Yazının sol alt (taban çizgisi) noktası */
  konum: Nokta
  genislikMm: number
  punto: number
  varsayilanKapali?: boolean
}

export type OptikAlan = BaloncukAlani | MetinAlani

export type OptikSablon = {
  id: string
  anahtar: string
  ad: string
  aciklama?: string | null
  kagitGenislikMm: number
  kagitYukseklikMm: number
  taramaUrl?: string | null
  /** Taramadaki eğiklik (x kayması / y); alan konumları düzeltilmiş, tarama değil */
  taramaEgimi?: number
  alanlar: OptikAlan[]
  aktif: boolean
  sistem: boolean
}

export type YaziciProfili = {
  id?: string
  ad: string
  kaydirmaXMm: number
  kaydirmaYMm: number
  olcekX: number
  olcekY: number
  /** Yalnızca belirli kodlama alanlarına ek düzeltme: alanKaydirmaAnahtari → mm (yatay: + sağa, dikey: + aşağı) */
  alanKaydirma?: Record<string, number>
}

export const alanKaydirmaAnahtari = (sablonAnahtari: string, alanId: string, yon: "x" | "y" = "x") =>
  `${sablonAnahtari}:${alanId}${yon === "y" ? ":y" : ""}`

export const VARSAYILAN_PROFIL: YaziciProfili = { ad: "Düzeltmesiz", kaydirmaXMm: 0, kaydirmaYMm: 0, olcekX: 1, olcekY: 1 }

export type Salon = { ad: string; kapasite: number }

/** Sınava özel baskı ayarı (sınavdan sınava değişen her şey burada) */
export type BaskiAyarlari = {
  /** Sınıf düzeyi ("3", "4", …) → şablon anahtarı; null = basılmayacak */
  sinifSablon: Record<string, string | null>
  /** Boş = tüm oturumlar; değer: `${sinavGunu}|${oturum}` */
  oturumlar: string[]
  kitapcik: { tur: "yok" | "sabit" | "donusumlu"; sabit: string; liste: string }
  sinavNo: { tur: "yok" | "sirali"; baslangic: number }
  salon: { aktif: boolean; salonlar: Salon[] }
  /** Oturum (ve salon) içinde sıralama; "derslik": Derslik ve Gözetmen ekranındaki yerleştirme sırası */
  siralama: "okul" | "ad" | "derslik"
  kurumKodu: string
  /** Şablon anahtarı → kapalı alan id'leri */
  kapaliAlanlar: Record<string, string[]>
}

export const VARSAYILAN_AYARLAR: BaskiAyarlari = {
  sinifSablon: {},
  oturumlar: [],
  kitapcik: { tur: "yok", sabit: "A", liste: "AB" },
  sinavNo: { tur: "yok", baslangic: 1 },
  salon: { aktif: false, salonlar: [] },
  siralama: "okul",
  kurumKodu: "",
  kapaliAlanlar: {},
}

/** Başvurudan baskı için gereken alanlar */
export type BaskiBasvurusu = {
  id: string
  ogrenciAdSoyad: string
  ogrenciTc: string
  okul: string
  ogrenciSinifi: string
  ogrenciSube?: string | null
  sinavGunu?: string | null
  oturum?: string | null
  babaCepTel?: string | null
  anneCepTel?: string | null
}

/** Derslik sıralamasında bir öğrencinin yeri (Derslik ve Gözetmen ekranından) */
export type DerslikYeri = { salonId: string; salonAd: string; salonSirasi: number; sira: number }

export type Daire = { x: number; y: number; r: number; /** Ait olduğu alanın id'si */ alan?: string }
export type Yazi = { x: number; y: number; metin: string; punto: number; genislikMm: number }
