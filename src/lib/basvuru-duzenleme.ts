import { AKTIF_BURSLULUK_DONEM, AKTIF_OTURUMLAR } from "@/lib/bursluluk"

/** Okulun düzeltebildiği başvuru alanları. */
export const BASVURU_ALANLARI = [
  "ogrenciAdSoyad", "ogrenciTc", "okul", "ogrenciSinifi", "ogrenciSube", "sinavGunu", "oturum",
  "anneAdSoyad", "anneMeslek", "anneCepTel", "anneIsAdresi",
  "babaAdSoyad", "babaMeslek", "babaCepTel", "babaIsAdresi",
  "adresIl", "adresIlce", "adresMahalle", "adresDetay", "email",
] as const

export type BasvuruAlani = (typeof BASVURU_ALANLARI)[number]
export type BasvuruDegerleri = Record<BasvuruAlani, string>
export type BasvuruHatalari = Partial<Record<BasvuruAlani, string>>

const ZORUNLU: BasvuruAlani[] = [
  "ogrenciAdSoyad", "ogrenciTc", "okul", "ogrenciSinifi",
  "anneAdSoyad", "anneMeslek", "anneCepTel", "babaAdSoyad", "babaMeslek", "babaCepTel",
]
const UZUN: BasvuruAlani[] = ["okul", "anneIsAdresi", "babaIsAdresi", "adresDetay"]

export const BASVURU_SINIFLARI = [3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => `${n}. Sınıf`)

/** Boş sınav günü ve şube kayıtlarda "Belirtilmedi" olarak durur. */
const VARSAYILAN: BasvuruHatalari = { sinavGunu: "Belirtilmedi", ogrenciSube: "Belirtilmedi" }

export function tcGecerli(tc: string): boolean {
  if (!/^[1-9]\d{10}$/.test(tc)) return false
  const d = tc.split("").map(Number)
  const onuncu = ((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10) + 10) % 10
  return d[9] === onuncu && d[10] === d.slice(0, 10).reduce((a, b) => a + b, 0) % 10
}

/** "0533 123 12 12", "+90 533…" → "5331231212" (kayıtların biçimi) */
export function telefonSadelestir(tel: string): string {
  return tel.replace(/\D/g, "").replace(/^(90|0)(?=5\d{9}$)/, "")
}

function sadelestir(alan: BasvuruAlani, deger: string): string {
  const kirpik = deger.trim().replace(/\s+/g, " ")
  if (alan === "ogrenciTc") return kirpik.replace(/\s/g, "")
  if (alan === "anneCepTel" || alan === "babaCepTel") return telefonSadelestir(kirpik)
  return kirpik || VARSAYILAN[alan] || ""
}

function alanHatasi(alan: BasvuruAlani, deger: string): string | null {
  if (!deger && ZORUNLU.includes(alan)) return "Bu alan zorunludur."
  if (deger.length > (UZUN.includes(alan) ? 300 : 120)) return "Çok uzun."
  if (alan === "ogrenciTc" && !tcGecerli(deger)) return "Geçersiz TC Kimlik No."
  if ((alan === "anneCepTel" || alan === "babaCepTel") && !/^5\d{9}$/.test(deger)) {
    return "5 ile başlayan 10 haneli numara girin (örn. 5331231212)."
  }
  if (alan === "ogrenciSinifi" && !BASVURU_SINIFLARI.includes(deger)) return "Listeden sınıf seçin."
  if (alan === "email" && deger && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(deger)) return "Geçersiz e-posta."
  return null
}

/**
 * Gönderilen alanları mevcut kayıtla karşılaştırır. Değişmeyen alan doğrulanmaz: eski kayıtlardaki
 * biçim farkları (örn. "0533…") başka bir alanın düzeltilmesini engellemez.
 */
export function basvuruDuzeltmesi(
  mevcut: BasvuruDegerleri & { donem: string },
  girdi: unknown
): { ok: true; degisen: Partial<BasvuruDegerleri> } | { ok: false; hatalar: BasvuruHatalari } {
  const kaynak = (girdi && typeof girdi === "object" ? girdi : {}) as Record<string, unknown>
  const degisen: Partial<BasvuruDegerleri> = {}
  const hatalar: BasvuruHatalari = {}

  for (const alan of BASVURU_ALANLARI) {
    const ham = kaynak[alan]
    if (ham === undefined || ham === mevcut[alan]) continue
    if (typeof ham !== "string") {
      hatalar[alan] = "Geçersiz değer."
      continue
    }
    const deger = sadelestir(alan, ham)
    if (deger === mevcut[alan]) continue
    const hata = alanHatasi(alan, deger)
    if (hata) hatalar[alan] = hata
    else degisen[alan] = deger
  }

  // Aktif dönemde gün ve oturum birlikte, tanımlı oturumlardan biri olmalı
  if (mevcut.donem === AKTIF_BURSLULUK_DONEM && (degisen.sinavGunu !== undefined || degisen.oturum !== undefined)) {
    const gun = degisen.sinavGunu ?? mevcut.sinavGunu
    const oturum = degisen.oturum ?? mevcut.oturum
    if (!AKTIF_OTURUMLAR.some((o) => o.gun === gun && o.oturum === oturum)) {
      hatalar.sinavGunu = "Listeden sınav oturumu seçin."
    }
  }

  return Object.keys(hatalar).length > 0 ? { ok: false, hatalar } : { ok: true, degisen }
}
