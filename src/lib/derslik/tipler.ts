export const DERSLIK_TURLERI = [
  { id: "DERSLIK", ad: "Derslik" },
  { id: "LABORATUVAR", ad: "Laboratuvar" },
  { id: "ATOLYE", ad: "Atölye" },
  { id: "SALON", ad: "Salon" },
  { id: "DIGER", ad: "Diğer" },
] as const

export const derslikTuruAdi = (id: string) => DERSLIK_TURLERI.find((t) => t.id === id)?.ad ?? "Diğer"

export type DerslikDto = {
  id: string
  ad: string
  kat: string
  tur: string
  kontenjan: number
  sinavKontenjan: number
  siraNo: number
  aktif: boolean
  notlar: string | null
}

export type SalonOgrencisi = {
  basvuruId: string
  adSoyad: string
  sinif: string
  okul: string
  tcSon4: string
  sira: number
  sabit: boolean
}

export type SalonGozetmeni = { staffId: string; ad: string; yayinda: boolean }

export type SinavSalonuDto = {
  id: string
  derslikId: string
  ad: string
  kat: string
  kontenjan: number
  ogrenciler: SalonOgrencisi[]
  gozetmenler: SalonGozetmeni[]
}

export type OturumOzeti = { key: string; etiket: string; tarih: string; basvuru: number }

export type BurslulukDerslikVerisi = {
  oturumlar: OturumOzeti[]
  oturumsuz: { id: string; adSoyad: string; sinif: string }[]
  oturum: string
  derslikler: DerslikDto[]
  salonlar: SinavSalonuDto[]
  atanmamis: Omit<SalonOgrencisi, "sira" | "sabit">[]
}

export type GozetmenAdayi = { id: string; ad: string; brans: string; izinli: boolean; izinBekliyor: boolean; gorevSayisi: number }
