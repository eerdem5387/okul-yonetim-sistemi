/**
 * Optik baskı: sunucu tarafı yardımcılar (hazır şablon eşitleme, girdi temizleme).
 */
import type { Prisma, PrismaClient } from "@prisma/client"
import { HAZIR_SABLONLAR } from "./hazir-sablonlar"
import { VARSAYILAN_AYARLAR, type BaskiAyarlari, type OptikAlan, type OptikSablon, type YaziciProfili } from "./tipler"

export const OKUMA = { module: "applications", action: "view" } as const
export const YAZMA = { module: "applications", action: "edit" } as const

/** Koddaki hazır şablonları veritabanına yazar (sistem şablonları her zaman koddaki hâline eşitlenir). */
export async function hazirSablonlariEsitle(prisma: PrismaClient) {
  for (const s of HAZIR_SABLONLAR) {
    const veri = {
      ad: s.ad,
      aciklama: s.aciklama ?? null,
      kagitGenislikMm: s.kagitGenislikMm,
      kagitYukseklikMm: s.kagitYukseklikMm,
      taramaUrl: s.taramaUrl ?? null,
      taramaEgimi: s.taramaEgimi ?? 0,
      alanlar: s.alanlar as unknown as Prisma.InputJsonValue,
    }
    const mevcut = await prisma.optikFormSablonu.findUnique({ where: { anahtar: s.anahtar }, select: { id: true, sistem: true, alanlar: true, ad: true, taramaEgimi: true } })
    if (!mevcut) {
      await prisma.optikFormSablonu.create({ data: { anahtar: s.anahtar, sistem: true, ...veri } })
    } else if (
      mevcut.sistem &&
      (JSON.stringify(mevcut.alanlar) !== JSON.stringify(s.alanlar) || mevcut.ad !== s.ad || mevcut.taramaEgimi !== veri.taramaEgimi)
    ) {
      await prisma.optikFormSablonu.update({ where: { id: mevcut.id }, data: veri })
    }
  }
}

type SablonSatiri = Awaited<ReturnType<PrismaClient["optikFormSablonu"]["findFirstOrThrow"]>>

export function sablonDto(s: SablonSatiri): OptikSablon {
  return {
    id: s.id,
    anahtar: s.anahtar,
    ad: s.ad,
    aciklama: s.aciklama,
    kagitGenislikMm: s.kagitGenislikMm,
    kagitYukseklikMm: s.kagitYukseklikMm,
    taramaUrl: s.taramaUrl,
    taramaEgimi: s.taramaEgimi,
    alanlar: (s.alanlar as unknown as OptikAlan[]) ?? [],
    aktif: s.aktif,
    sistem: s.sistem,
  }
}

const sayi = (v: unknown, varsayilan: number, min: number, max: number) => {
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : varsayilan
}
const metin = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "")

function alanKaydirmaTemizle(v: object): Record<string, number> {
  const sonuc: Record<string, number> = {}
  for (const [k, val] of Object.entries(v).slice(0, 200)) {
    const mm = sayi(val, 0, -4, 4)
    if (mm && /^[\w-]{1,80}:[\w-]{1,60}(:y)?$/.test(k)) sonuc[k] = mm
  }
  return sonuc
}

export function profilTemizle(v: unknown): Omit<YaziciProfili, "id"> | null {
  if (!v || typeof v !== "object") return null
  const o = v as Record<string, unknown>
  const ad = metin(o.ad, 80)
  if (!ad) return null
  return {
    ad,
    kaydirmaXMm: sayi(o.kaydirmaXMm, 0, -20, 20),
    kaydirmaYMm: sayi(o.kaydirmaYMm, 0, -20, 20),
    olcekX: sayi(o.olcekX, 1, 0.9, 1.1),
    olcekY: sayi(o.olcekY, 1, 0.9, 1.1),
    // Gönderilmediyse kayıtlı değer korunur
    ...(o.alanKaydirma && typeof o.alanKaydirma === "object" ? { alanKaydirma: alanKaydirmaTemizle(o.alanKaydirma) } : {}),
  }
}

/** İstemciden gelen baskı ayarını güvenli biçime getirir */
export function ayarTemizle(v: unknown): BaskiAyarlari {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>
  const d = VARSAYILAN_AYARLAR
  const sinifSablon: Record<string, string | null> = {}
  if (o.sinifSablon && typeof o.sinifSablon === "object") {
    for (const [k, val] of Object.entries(o.sinifSablon as Record<string, unknown>)) {
      if (/^\d{1,2}$/.test(k)) sinifSablon[k] = typeof val === "string" && val ? val.slice(0, 80) : null
    }
  }
  const kit = (o.kitapcik ?? {}) as Record<string, unknown>
  const no = (o.sinavNo ?? {}) as Record<string, unknown>
  const salon = (o.salon ?? {}) as Record<string, unknown>
  const kapaliAlanlar: Record<string, string[]> = {}
  if (o.kapaliAlanlar && typeof o.kapaliAlanlar === "object") {
    for (const [k, val] of Object.entries(o.kapaliAlanlar as Record<string, unknown>)) {
      if (Array.isArray(val)) kapaliAlanlar[k.slice(0, 80)] = val.filter((x): x is string => typeof x === "string").slice(0, 100)
    }
  }
  return {
    sinifSablon,
    oturumlar: Array.isArray(o.oturumlar) ? o.oturumlar.filter((x): x is string => typeof x === "string").slice(0, 50) : [],
    kitapcik: {
      tur: kit.tur === "sabit" || kit.tur === "donusumlu" ? kit.tur : "yok",
      sabit: metin(kit.sabit, 1).toUpperCase() || d.kitapcik.sabit,
      liste: metin(kit.liste, 6).toUpperCase().replace(/[^A-Z]/g, "") || d.kitapcik.liste,
    },
    sinavNo: { tur: no.tur === "sirali" ? "sirali" : "yok", baslangic: Math.round(sayi(no.baslangic, 1, 0, 99_999_999)) },
    salon: {
      aktif: salon.aktif === true,
      salonlar: Array.isArray(salon.salonlar)
        ? salon.salonlar
            .map((s) => ({ ad: metin((s as Record<string, unknown>)?.ad, 40), kapasite: Math.round(sayi((s as Record<string, unknown>)?.kapasite, 0, 0, 1000)) }))
            .slice(0, 200)
        : [],
    },
    siralama: o.siralama === "ad" || o.siralama === "derslik" ? o.siralama : "okul",
    kurumKodu: metin(o.kurumKodu, 12).replace(/\D/g, ""),
    kapaliAlanlar,
  }
}

export const kisiAdi = (a: { firstName?: string | null; lastName?: string | null }) =>
  [a.firstName, a.lastName].filter(Boolean).join(" ") || null
