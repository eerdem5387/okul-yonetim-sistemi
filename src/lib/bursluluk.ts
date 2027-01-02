import type { Prisma, PrismaClient } from "@prisma/client"

/**
 * Aktif bursluluk sınavı dönemi. "Bursluluk Başvuruları" sayfası yalnızca bu dönemi,
 * "Bursluluk Arşivi" sayfası geçmiş dönemleri listeler.
 * Yeni dönem açılırken başvuru sistemindeki BURSLULUK_DONEM ile birlikte güncellenmelidir.
 */
export const AKTIF_BURSLULUK_DONEM = "2027-2028"

/** Dönem bilgisi taşımayan (eski) başvurular bu döneme aittir. */
export const ESKI_BURSLULUK_DONEM = "2026-2027"

export const donemEtiketi = (donem: string) => donem.replace("-", " - ")

/** Gelen webhook/sync verisindeki dönemi güvenli biçimde okur. */
export function payloadDonem(value: unknown): string {
  return typeof value === "string" && /^\d{4}-\d{4}$/.test(value.trim()) ? value.trim() : ESKI_BURSLULUK_DONEM
}

export type BasvuruGecmisi = { basvuruSayisi: number; donemler: string[] }

/**
 * Verilen TC'lerin hangi dönemlerde başvurduğunu döner (en yeni dönem önce).
 */
export async function basvuruGecmisleri(
  prisma: PrismaClient,
  tcler: string[]
): Promise<Map<string, BasvuruGecmisi>> {
  const map = new Map<string, BasvuruGecmisi>()
  const unique = Array.from(new Set(tcler.filter(Boolean)))
  if (unique.length === 0) return map

  const rows = await prisma.basvuru.groupBy({
    by: ["ogrenciTc", "donem"],
    where: { ogrenciTc: { in: unique } },
  })
  for (const r of rows) {
    const g = map.get(r.ogrenciTc) ?? { basvuruSayisi: 0, donemler: [] }
    if (!g.donemler.includes(r.donem)) g.donemler.push(r.donem)
    map.set(r.ogrenciTc, g)
  }
  for (const g of map.values()) {
    g.donemler.sort((a, b) => b.localeCompare(a))
    g.basvuruSayisi = g.donemler.length
  }
  return map
}

/** Birden fazla dönemde başvurusu olan TC'ler. */
export async function tekrarBasvuranTcler(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ ogrenciTc: string }>>`
    SELECT "ogrenciTc" FROM "basvurular"
    GROUP BY "ogrenciTc"
    HAVING COUNT(DISTINCT "donem") > 1
  `
  return rows.map((r) => r.ogrenciTc)
}

/**
 * Liste, istatistik ve Excel uçlarında ortak kullanılan dönem / tekrar filtresi.
 * - donem: belirtilmezse aktif dönem
 * - tekrar=1: yalnızca birden fazla dönemde başvurmuş öğrenciler
 */
export async function donemKosullari(
  prisma: PrismaClient,
  searchParams: URLSearchParams
): Promise<Prisma.BasvuruWhereInput[]> {
  const donem = searchParams.get("donem")?.trim() || AKTIF_BURSLULUK_DONEM
  const kosullar: Prisma.BasvuruWhereInput[] = [{ donem }]
  if (searchParams.get("tekrar") === "1") {
    kosullar.push({ ogrenciTc: { in: await tekrarBasvuranTcler(prisma) } })
  }
  return kosullar
}

/**
 * Aktif dönemin sınav oturumları. Başvuru sistemindeki OTURUMLAR ile aynı olmalıdır;
 * başvuru `sinavGunu` ("9 Ocak - Cumartesi") ve `oturum` ("1. Oturum - 09.30") olarak gelir.
 * `tarih` gözetmen görevleri için (YYYY-AA-GG). `key` derslik atamalarında saklanır; değiştirmeyin.
 */
export const AKTIF_OTURUMLAR = [
  { key: "9-ocak-1", gun: "9 Ocak - Cumartesi", oturum: "1. Oturum - 09.30", tarih: "2027-01-09" },
  { key: "9-ocak-2", gun: "9 Ocak - Cumartesi", oturum: "2. Oturum - 13.30", tarih: "2027-01-09" },
  { key: "10-ocak-1", gun: "10 Ocak - Pazar", oturum: "1. Oturum - 09.30", tarih: "2027-01-10" },
] as const

/**
 * Kontenjanı sınırlı oturumlar (oturum anahtarı → aktif dönemde en çok başvuru).
 * Yalnızca okul sisteminden oturum değiştirmeyi sınırlar; webhook/sync ile gelen başvurular
 * başvuru sitesindeki kendi kontenjanından geçtiği için engellenmez.
 * 9 Ocak 2. oturum (2 Ocak 2027): sitede 357 başvuruya son 5 yer (362) açıldı; okul sisteminde
 * 370 kayıt vardı (taşımalar ve yalnız okulda olan kayıtlar) ve taşıma bu sayıda kapatıldı.
 */
export const OTURUM_KONTENJANLARI: Readonly<Record<string, number>> = {
  "9-ocak-2": 370,
}

export const KONTENJAN_DOLU_MESAJI = "Bu oturum için kontenjanımız dolmuştur."

type BasvuruSayaci = { basvuru: { count: (a: { where: Prisma.BasvuruWhereInput }) => Promise<number> } }

/** Sınırlı oturumların aktif dönemdeki kalan yerleri; `haric` başvuru sayılmaz */
export async function oturumKalanYerleri(db: BasvuruSayaci, haric?: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  for (const [key, kontenjan] of Object.entries(OTURUM_KONTENJANLARI)) {
    const o = AKTIF_OTURUMLAR.find((x) => x.key === key)
    if (!o) continue
    const sayi = await db.basvuru.count({
      where: { donem: AKTIF_BURSLULUK_DONEM, sinavGunu: o.gun, oturum: o.oturum, ...(haric ? { id: { not: haric } } : {}) },
    })
    out[key] = Math.max(0, kontenjan - sayi)
  }
  return out
}

/** "9 Ocak Cumartesi · 1. Oturum - 09.30" — oturum yoksa yalnızca gün. */
export function sinavOturumuEtiketi(sinavGunu: string | null | undefined, oturum?: string | null): string {
  const gun = sinavGunu && sinavGunu !== "Belirtilmedi" ? sinavGunu.replace(" - ", " ") : ""
  if (!gun) return "Belirtilmedi"
  return oturum ? `${gun} · ${oturum}` : gun
}

/** Filtre değerinin (oturum anahtarı, "Cumartesi" veya "Pazar") okunabilir adı. */
export function sinavGunuFiltreEtiketi(value: string): string {
  const o = AKTIF_OTURUMLAR.find((x) => x.key === value)
  if (o) return sinavOturumuEtiketi(o.gun, o.oturum)
  if (value === "Cumartesi") return "10 Ocak Cumartesi"
  if (value === "Pazar") return "11 Ocak Pazar"
  return value
}

/**
 * `sinavGunu` filtre parametresini sorgu koşuluna çevirir.
 * - Oturum anahtarı (örn. "9-ocak-1"): gün + oturum birebir eşleşir
 * - "Cumartesi" / "Pazar": gün adına göre (geçmiş dönemler)
 */
export function sinavGunuKosulu(value: string): Prisma.BasvuruWhereInput | null {
  if (!value) return null
  const o = AKTIF_OTURUMLAR.find((x) => x.key === value)
  if (o) return { sinavGunu: o.gun, oturum: o.oturum }
  return { sinavGunu: { contains: value, mode: "insensitive" } }
}
