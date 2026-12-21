/**
 * Bursluluk sınavı derslik ve gözetmen atamaları (sunucu).
 */
import { NextResponse } from "next/server"
import type { Prisma, StaffDepartment } from "@prisma/client"
import { AKTIF_BURSLULUK_DONEM, AKTIF_OTURUMLAR, sinavOturumuEtiketi } from "@/lib/bursluluk"
import { notifyStaff } from "@/lib/neredeyiz/notify"
import type { DutyRuleResult } from "@/lib/duties/compute"
import type { DutyRuleKey } from "@/lib/duties/rules"
import { sinifNo } from "@/lib/optik-baski/veri"
import { prisma } from "@/lib/prisma"
import { BLOK_SIRASI, DERSLIK_ADI, DERSLIK_SIRASI, tamAd } from "./sorgu"
import type { BurslulukDerslikVerisi, GozetmenAdayi } from "./tipler"
import { bosSira, yerlestir } from "./yerlestirme"

export const OKUMA = { module: "applications", action: "view" } as const
export const YAZMA = { module: "applications", action: "edit" } as const

/** Kullanıcıya gösterilecek kural hatası */
export class KuralHatasi extends Error {
  constructor(
    message: string,
    public ek: Record<string, unknown> = {}
  ) {
    super(message)
  }
}

export async function kuralYaniti(is: () => Promise<unknown>): Promise<NextResponse> {
  try {
    return NextResponse.json((await is()) ?? { success: true })
  } catch (e) {
    if (e instanceof KuralHatasi) return NextResponse.json({ error: e.message, ...e.ek }, { status: 400 })
    console.error("[bursluluk-derslik]", e)
    return NextResponse.json({ error: "İşlem tamamlanamadı, sayfayı yenileyip tekrar deneyin" }, { status: 500 })
  }
}

export function oturumBul(key: unknown) {
  const o = AKTIF_OTURUMLAR.find((x) => x.key === key)
  if (!o) throw new KuralHatasi("Sınav oturumu bulunamadı")
  return o
}
type Oturum = ReturnType<typeof oturumBul>

export const oturumEtiketi = (o: Oturum) => sinavOturumuEtiketi(o.gun, o.oturum)

const DONEM = AKTIF_BURSLULUK_DONEM
const basvuruKosulu = (o: Oturum): Prisma.BasvuruWhereInput => ({ donem: DONEM, sinavGunu: o.gun, oturum: o.oturum })

type Tx = Prisma.TransactionClient

/** Aynı oturumda iki kişinin eşzamanlı atamasını sıraya sokar */
function kilitli<T>(o: Oturum, is: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bursluluk-derslik:${DONEM}:${o.key}`}))`
      return is(tx as unknown as Tx)
    },
    { timeout: 30_000, maxWait: 10_000 }
  ) as Promise<T>
}

/** Başvurusu artık bu oturumda olmayan öğrencilerin yerini boşaltır */
async function eskileriTemizle(tx: Tx, o: Oturum) {
  await tx.burslulukYerlestirme.deleteMany({
    where: { salon: { donem: DONEM, oturumKey: o.key }, NOT: { basvuru: basvuruKosulu(o) } },
  })
}

const kisi = (b: { id: string; ogrenciAdSoyad: string; ogrenciSinifi: string; okul: string; ogrenciTc: string }) => ({
  basvuruId: b.id,
  adSoyad: b.ogrenciAdSoyad.replace(/\s+/g, " ").trim(),
  sinif: sinifNo(b.ogrenciSinifi),
  okul: b.okul,
  tcSon4: b.ogrenciTc.slice(-4),
})
const KISI_SECIMI = { id: true, ogrenciAdSoyad: true, ogrenciSinifi: true, okul: true, ogrenciTc: true } as const

export async function burslulukDerslikVerisi(key: string): Promise<BurslulukDerslikVerisi> {
  const o = oturumBul(key)
  const [gruplar, oturumsuz, bloklar, derslikler, salonlar, basvurular] = await Promise.all([
    prisma.basvuru.groupBy({ by: ["sinavGunu", "oturum"], where: { donem: DONEM }, _count: { _all: true } }),
    prisma.basvuru.findMany({
      where: { donem: DONEM, NOT: AKTIF_OTURUMLAR.map((x) => ({ sinavGunu: x.gun, oturum: x.oturum })).reduce((a, x) => ({ OR: [...a.OR, x] }), { OR: [] as Prisma.BasvuruWhereInput[] }) },
      select: { id: true, ogrenciAdSoyad: true, ogrenciSinifi: true },
      orderBy: { ogrenciAdSoyad: "asc" },
    }),
    prisma.derslikBlok.findMany({ select: { id: true, ad: true, siraNo: true }, orderBy: BLOK_SIRASI }),
    prisma.derslik.findMany({ orderBy: DERSLIK_SIRASI }),
    prisma.burslulukSinavSalonu.findMany({
      where: { donem: DONEM, oturumKey: o.key },
      include: {
        derslik: { select: DERSLIK_ADI },
        yerlestirmeler: { select: { basvuruId: true, sira: true, sabit: true }, orderBy: { sira: "asc" } },
        gozetmenler: { include: { staff: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: "asc" } },
      },
      orderBy: DERSLIK_SIRASI.map((derslik) => ({ derslik })),
    }),
    prisma.basvuru.findMany({ where: basvuruKosulu(o), select: KISI_SECIMI }),
  ])
  const kisiler = new Map(basvurular.map((b) => [b.id, kisi(b)]))
  const yerlesen = new Set<string>()
  const salonDto = salonlar.map((s) => ({
    id: s.id,
    derslikId: s.derslikId,
    ad: tamAd(s.derslik),
    kat: s.derslik.kat,
    kontenjan: s.kontenjan,
    ogrenciler: s.yerlestirmeler.flatMap((y) => {
      const k = kisiler.get(y.basvuruId)
      if (!k) return [] // oturumu sonradan değişmiş; ilk atamada temizlenir
      yerlesen.add(y.basvuruId)
      return [{ ...k, sira: y.sira, sabit: y.sabit }]
    }),
    gozetmenler: s.gozetmenler.map((g) => ({ staffId: g.staffId, ad: `${g.staff.firstName} ${g.staff.lastName}`, yayinda: !!g.yayinTarihi })),
  }))
  return {
    oturumlar: AKTIF_OTURUMLAR.map((x) => ({
      key: x.key,
      etiket: oturumEtiketi(x),
      tarih: x.tarih,
      basvuru: gruplar.find((g) => g.sinavGunu === x.gun && g.oturum === x.oturum)?._count._all ?? 0,
    })),
    oturumsuz: oturumsuz.map((b) => ({ id: b.id, adSoyad: b.ogrenciAdSoyad, sinif: sinifNo(b.ogrenciSinifi) })),
    oturum: o.key,
    bloklar,
    derslikler: derslikler.map(({ id, ad, blokId, kat, tur, kontenjan, sinavKontenjan, siraNo, aktif, notlar }) => ({ id, ad, blokId, kat, tur, kontenjan, sinavKontenjan, siraNo, aktif, notlar })),
    salonlar: salonDto,
    atanmamis: [...kisiler.values()]
      .filter((k) => !yerlesen.has(k.basvuruId))
      .sort((a, b) => Number(a.sinif) - Number(b.sinif) || a.adSoyad.localeCompare(b.adSoyad, "tr")),
  }
}

/** Oturumda kullanılacak derslikleri ve kontenjanlarını kaydeder */
export async function salonlariKaydet(key: unknown, istek: unknown, onay: boolean) {
  const o = oturumBul(key)
  const istenen = new Map<string, number>()
  for (const x of Array.isArray(istek) ? istek : []) {
    const kontenjan = Number(x?.kontenjan)
    if (typeof x?.derslikId !== "string") continue
    if (!Number.isInteger(kontenjan) || kontenjan < 1 || kontenjan > 1000) throw new KuralHatasi("Kontenjan 1 ile 1000 arasında tam sayı olmalı")
    istenen.set(x.derslikId, kontenjan)
  }
  const iptal = await kilitli(o, async (tx) => {
    await eskileriTemizle(tx, o)
    const [mevcut, derslikler] = await Promise.all([
      tx.burslulukSinavSalonu.findMany({
        where: { donem: DONEM, oturumKey: o.key },
        include: { derslik: { select: DERSLIK_ADI }, gozetmenler: true, _count: { select: { yerlestirmeler: true } } },
      }),
      tx.derslik.findMany({ where: { id: { in: [...istenen.keys()] } }, select: { id: true, aktif: true, ...DERSLIK_ADI } }),
    ])
    const mevcutId = new Map(mevcut.map((m) => [m.derslikId, m]))
    for (const id of istenen.keys()) {
      const d = derslikler.find((x) => x.id === id)
      if (!d) throw new KuralHatasi("Seçilen derslik bulunamadı")
      if (!d.aktif && !mevcutId.has(id)) throw new KuralHatasi(`${tamAd(d)} pasif, sınavda kullanılamaz`)
    }
    const cikan = mevcut.filter((m) => !istenen.has(m.derslikId))
    const etkilenen = cikan.filter((m) => m._count.yerlestirmeler || m.gozetmenler.length)
    if (etkilenen.length && !onay) {
      const n = etkilenen.reduce((t, m) => t + m._count.yerlestirmeler, 0)
      const g = etkilenen.reduce((t, m) => t + m.gozetmenler.length, 0)
      throw new KuralHatasi(`${etkilenen.map((m) => tamAd(m.derslik)).join(", ")} çıkarılırsa ${n} öğrenci ve ${g} gözetmen açıkta kalır.`, { onayGerekli: true })
    }
    for (const m of mevcut) {
      const k = istenen.get(m.derslikId)
      if (k === undefined || k === m.kontenjan) continue
      if (k < m._count.yerlestirmeler) throw new KuralHatasi(`${tamAd(m.derslik)} dersliğinde ${m._count.yerlestirmeler} öğrenci var, kontenjan ${k} yapılamaz`)
      await tx.burslulukSinavSalonu.update({ where: { id: m.id }, data: { kontenjan: k } })
    }
    if (cikan.length) await tx.burslulukSinavSalonu.deleteMany({ where: { id: { in: cikan.map((m) => m.id) } } })
    const yeni = [...istenen].filter(([id]) => !mevcutId.has(id))
    if (yeni.length) {
      await tx.burslulukSinavSalonu.createMany({ data: yeni.map(([derslikId, kontenjan]) => ({ donem: DONEM, oturumKey: o.key, derslikId, kontenjan })) })
    }
    return cikan.flatMap((m) => m.gozetmenler.filter((g) => g.yayinTarihi).map((g) => ({ staffId: g.staffId, derslik: tamAd(m.derslik) })))
  })
  await iptalBildir(o, iptal)
}

/** Otomatik yerleştirme. "tamamla": yalnızca yeri olmayanlar; "bastan": elle sabitlenenler dışında herkes yeniden dağıtılır. */
export async function otomatikAta(key: unknown, mod: unknown) {
  const o = oturumBul(key)
  return kilitli(o, async (tx) => {
    await eskileriTemizle(tx, o)
    if (mod === "bastan") {
      await tx.burslulukYerlestirme.deleteMany({ where: { sabit: false, salon: { donem: DONEM, oturumKey: o.key } } })
    }
    const [salonlar, bekleyen] = await Promise.all([
      tx.burslulukSinavSalonu.findMany({
        where: { donem: DONEM, oturumKey: o.key },
        include: { yerlestirmeler: { select: { sira: true, basvuru: { select: { ogrenciSinifi: true } } } } },
        orderBy: DERSLIK_SIRASI.map((derslik) => ({ derslik })),
      }),
      tx.basvuru.findMany({
        where: { ...basvuruKosulu(o), derslikYeri: { is: null } },
        select: { id: true, ogrenciAdSoyad: true, ogrenciSinifi: true, createdAt: true },
      }),
    ])
    if (!salonlar.length) throw new KuralHatasi("Önce bu oturumda kullanılacak derslikleri seçip kaydedin")
    const sonuc = yerlestir(
      salonlar.map((s) => ({
        id: s.id,
        kontenjan: s.kontenjan,
        dolu: s.yerlestirmeler.map((y) => ({ sira: y.sira, sinif: sinifNo(y.basvuru.ogrenciSinifi) })),
      })),
      bekleyen.map((b) => ({ id: b.id, adSoyad: b.ogrenciAdSoyad.trim(), sinif: sinifNo(b.ogrenciSinifi), basvuruZamani: b.createdAt.getTime() }))
    )
    if (sonuc.atamalar.length) await tx.burslulukYerlestirme.createMany({ data: sonuc.atamalar })
    return { yerlesen: sonuc.atamalar.length, acikta: sonuc.acikta.length }
  })
}

/** Öğrenciyi elle taşır (sabitlenir), yerini boşaltır (salonId null) ya da sabitliğini değiştirir */
export async function ogrenciGuncelle(istek: { basvuruId?: unknown; salonId?: unknown; sabit?: unknown }) {
  const basvuruId = typeof istek.basvuruId === "string" ? istek.basvuruId : ""
  const b = await prisma.basvuru.findUnique({ where: { id: basvuruId }, select: { donem: true, sinavGunu: true, oturum: true } })
  const o = b && b.donem === DONEM ? AKTIF_OTURUMLAR.find((x) => x.gun === b.sinavGunu && x.oturum === b.oturum) : undefined
  if (!o) throw new KuralHatasi("Öğrencinin sınav oturumu belli değil")
  await kilitli(o, async (tx) => {
    if (istek.salonId === undefined) {
      await tx.burslulukYerlestirme.updateMany({ where: { basvuruId }, data: { sabit: istek.sabit === true } })
      return
    }
    await eskileriTemizle(tx, o)
    if (istek.salonId === null) {
      await tx.burslulukYerlestirme.deleteMany({ where: { basvuruId } })
      return
    }
    const salon = await tx.burslulukSinavSalonu.findFirst({
      where: { id: String(istek.salonId), donem: DONEM, oturumKey: o.key },
      include: { derslik: { select: DERSLIK_ADI }, yerlestirmeler: { select: { sira: true, basvuruId: true } } },
    })
    if (!salon) throw new KuralHatasi("Derslik bu oturumda kullanılmıyor")
    if (salon.yerlestirmeler.some((y) => y.basvuruId === basvuruId)) return
    const sira = bosSira(salon.kontenjan, salon.yerlestirmeler.map((y) => y.sira))
    if (sira === null) throw new KuralHatasi(`${tamAd(salon.derslik)} dolu`)
    await tx.burslulukYerlestirme.upsert({
      where: { basvuruId },
      create: { basvuruId, salonId: salon.id, sira, sabit: true },
      update: { salonId: salon.id, sira, sabit: true },
    })
  })
}

// ── Gözetmenler ──────────────────────────────────────────────────────────────────────

const GOZETMEN_BOLUMLERI: StaffDepartment[] = ["OGRETMEN", "REHBERLIK", "BAS_REHBERLIK"]

async function izinler(o: Oturum) {
  const bas = new Date(`${o.tarih}T00:00:00.000Z`)
  // İzin tarihleri gün başı ya da İstanbul saatiyle kayıtlı olabilir; gün iki yandan pay bırakılarak aranır
  const rows = await prisma.staffLeave.findMany({
    where: { status: { in: ["APPROVED", "PENDING"] }, startDate: { lt: new Date(bas.getTime() + 21 * 3600_000) }, endDate: { gte: new Date(bas.getTime() - 3 * 3600_000) } },
    select: { staffId: true, status: true },
  })
  return {
    onayli: new Set(rows.filter((r) => r.status === "APPROVED").map((r) => r.staffId)),
    bekleyen: new Set(rows.filter((r) => r.status === "PENDING").map((r) => r.staffId)),
  }
}

export async function gozetmenAdaylari(key: unknown): Promise<GozetmenAdayi[]> {
  const o = oturumBul(key)
  const [personel, izin] = await Promise.all([
    prisma.staff.findMany({
      where: { isActive: true, department: { in: GOZETMEN_BOLUMLERI } },
      select: { id: true, firstName: true, lastName: true, subject: true, _count: { select: { burslulukGozetmenlikleri: { where: { salon: { donem: DONEM } } } } } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
    izinler(o),
  ])
  return personel.map((p) => ({
    id: p.id,
    ad: `${p.firstName} ${p.lastName}`,
    brans: p.subject ?? "",
    izinli: izin.onayli.has(p.id),
    izinBekliyor: izin.bekleyen.has(p.id),
    gorevSayisi: p._count.burslulukGozetmenlikleri,
  }))
}

/** Bir dersliğin gözetmenlerini kaydeder. Yayınlanmış görevi kaldırılan öğretmene iptal bildirimi gider. */
export async function gozetmenleriKaydet(istek: { salonId?: unknown; staffIds?: unknown }) {
  const staffIds = [...new Set((Array.isArray(istek.staffIds) ? istek.staffIds : []).filter((x): x is string => typeof x === "string"))].slice(0, 10)
  const ilk = await prisma.burslulukSinavSalonu.findUnique({ where: { id: String(istek.salonId ?? "") }, select: { id: true, donem: true, oturumKey: true } })
  if (!ilk || ilk.donem !== DONEM) throw new KuralHatasi("Derslik bulunamadı")
  const o = oturumBul(ilk.oturumKey)
  const izin = await izinler(o)
  const iptal = await kilitli(o, async (tx) => {
    const salonlar = await tx.burslulukSinavSalonu.findMany({
      where: { donem: DONEM, oturumKey: o.key },
      include: { derslik: { select: DERSLIK_ADI }, gozetmenler: { include: { staff: { select: { firstName: true, lastName: true } } } } },
    })
    const salon = salonlar.find((s) => s.id === ilk.id)
    if (!salon) throw new KuralHatasi("Derslik bulunamadı")
    const eklenen = staffIds.filter((id) => !salon.gozetmenler.some((g) => g.staffId === id))
    for (const s of salonlar) {
      const g = s.id === salon.id ? undefined : s.gozetmenler.find((x) => staffIds.includes(x.staffId))
      if (g) throw new KuralHatasi(`${g.staff.firstName} ${g.staff.lastName} bu oturumda ${tamAd(s.derslik)} dersliğinde görevli`)
    }
    if (eklenen.length) {
      const uygun = await tx.staff.findMany({ where: { id: { in: eklenen }, isActive: true, department: { in: GOZETMEN_BOLUMLERI } }, select: { id: true, firstName: true, lastName: true } })
      if (uygun.length !== eklenen.length) throw new KuralHatasi("Seçilen öğretmen bulunamadı ya da pasif")
      const izinli = uygun.find((u) => izin.onayli.has(u.id))
      if (izinli) throw new KuralHatasi(`${izinli.firstName} ${izinli.lastName} o gün izinli`)
      await tx.burslulukGozetmen.createMany({ data: eklenen.map((staffId) => ({ salonId: salon.id, staffId })) })
    }
    const cikan = salon.gozetmenler.filter((g) => !staffIds.includes(g.staffId))
    if (cikan.length) await tx.burslulukGozetmen.deleteMany({ where: { id: { in: cikan.map((g) => g.id) } } })
    return cikan.filter((g) => g.yayinTarihi).map((g) => ({ staffId: g.staffId, derslik: tamAd(salon.derslik) }))
  })
  await iptalBildir(o, iptal)
}

/** Bildirime dokununca öğretmen ya da rehberlik ana sayfası (Sorumluluklarım kartı) açılır */
async function gozetmeneBildir(staffId: string, title: string, message: string) {
  const staff = await prisma.staff.findUnique({ where: { id: staffId }, select: { department: true } })
  await notifyStaff({
    staffIds: [staffId],
    type: "SORUMLULUK",
    title,
    message,
    push: { kind: "duty", href: staff?.department === "OGRETMEN" ? "/ogretmen" : "/rehberlik" },
  })
}

async function iptalBildir(o: Oturum, liste: { staffId: string; derslik: string }[]) {
  for (const x of liste) {
    await gozetmeneBildir(x.staffId, "Gözetmenlik göreviniz kaldırıldı", `Bursluluk sınavı: ${oturumEtiketi(o)}, ${x.derslik}`)
  }
}

/** Taslak gözetmen atamalarını yayınlar: görev öğretmene düşer ve bildirim gider */
export async function gozetmenleriYayinla(key: unknown) {
  const o = oturumBul(key)
  const yeni = await kilitli(o, async (tx) => {
    const rows = await tx.burslulukGozetmen.findMany({
      where: { yayinTarihi: null, salon: { donem: DONEM, oturumKey: o.key } },
      include: { salon: { select: { derslik: { select: DERSLIK_ADI } } } },
    })
    if (rows.length) await tx.burslulukGozetmen.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { yayinTarihi: new Date() } })
    return rows
  })
  await Promise.all(
    yeni.map((g) =>
      gozetmeneBildir(
        g.staffId,
        "Bursluluk sınavı gözetmenliği",
        `${oturumEtiketi(o)}, ${[tamAd(g.salon.derslik), g.salon.derslik.kat].filter(Boolean).join(" · ")}`
      )
    )
  )
  return { yayinlanan: yeni.length }
}

/** Öğretmenin yayınlanmış, tarihi geçmemiş gözetmenlikleri: "Sorumluluklarım" kartında bir satır */
export async function gozetmenSorumlulugu(staffId: string, bugun: string): Promise<DutyRuleResult | null> {
  const rows = await prisma.burslulukGozetmen.findMany({
    where: { staffId, yayinTarihi: { not: null }, salon: { donem: DONEM } },
    include: { salon: { select: { oturumKey: true, derslik: { select: DERSLIK_ADI } } } },
  })
  const gorevler = AKTIF_OTURUMLAR.flatMap((o) =>
    o.tarih < bugun ? [] : rows.filter((r) => r.salon.oturumKey === o.key).map((r) => ({ o, r }))
  )
  if (!gorevler.length) return null
  const yer = (r: (typeof rows)[number]) => [tamAd(r.salon.derslik), r.salon.derslik.kat].filter(Boolean).join(" · ")
  const ilk = gorevler[0]
  return {
    // Takip kuralı değil, atanmış görev: yalnızca /api/duties/me yanıtına eklenir, puanlanmaz ve kaydedilmez
    rule: "gozetmenlik" as DutyRuleKey,
    label: "Sınav gözetmenliği",
    expected: gorevler.length,
    done: 0,
    pct: null,
    status: "soon",
    window: "Bursluluk sınavı",
    summary: `Bursluluk: ${oturumEtiketi(ilk.o)}, ${yer(ilk.r)}${gorevler.length > 1 ? ` (+${gorevler.length - 1} görev)` : ""}`,
    open: gorevler.length,
    missing: gorevler.map(({ o, r }) => ({
      key: `gozetmenlik:${r.id}`,
      label: `Bursluluk sınavı: ${yer(r)}`,
      detail: oturumEtiketi(o),
      day: o.tarih,
      severity: "remind",
    })),
  }
}
