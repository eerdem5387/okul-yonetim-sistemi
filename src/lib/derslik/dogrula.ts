import { DERSLIK_TURLERI, type DerslikDto } from "./tipler"

export type DerslikVerisi = Omit<DerslikDto, "id">

const metin = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")
const adet = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v)
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : null
}

export const blokAdi = (v: unknown) => metin(v, 40)

/** Formdan gelen dersliği denetler; hata varsa mesajı döner */
export function derslikDogrula(v: unknown): { ok: true; veri: DerslikVerisi } | { ok: false; hata: string } {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>
  const ad = metin(o.ad, 60)
  if (!ad) return { ok: false, hata: "Derslik adı gerekli" }
  const kontenjan = adet(o.kontenjan)
  const sinavKontenjan = adet(o.sinavKontenjan)
  if (!kontenjan || !sinavKontenjan) return { ok: false, hata: `${ad}: kontenjanlar 1 ile 1000 arasında tam sayı olmalı` }
  const siraNo = Number(o.siraNo)
  return {
    ok: true,
    veri: {
      ad,
      blokId: typeof o.blokId === "string" && o.blokId ? o.blokId : null,
      kat: metin(o.kat, 40),
      tur: DERSLIK_TURLERI.some((t) => t.id === o.tur) ? (o.tur as string) : "DERSLIK",
      kontenjan,
      sinavKontenjan,
      siraNo: Number.isInteger(siraNo) ? Math.max(0, Math.min(9999, siraNo)) : 0,
      aktif: o.aktif !== false,
      notlar: metin(o.notlar, 300) || null,
    },
  }
}

/** Büyük/küçük harf ve boşluk farkını yok sayan ad karşılaştırma anahtarı */
export const adAnahtari = (ad: string) => ad.toLocaleUpperCase("tr-TR").replace(/[^\p{L}\p{N}]/gu, "")

/** Derslik adı yalnızca kendi bloğunda tekil olmalı */
export const derslikAnahtari = (d: { ad: string; blokId: string | null }) => `${d.blokId ?? ""}:${adAnahtari(d.ad)}`
