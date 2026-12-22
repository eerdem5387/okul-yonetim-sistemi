/**
 * Baskı planı: hangi öğrenci, hangi formla, hangi sırayla; sınav no / kitapçık / salon-sıra ataması.
 * Aynı ayar ve aynı başvurularla her seferinde aynı sonucu verir.
 */
import { kapaliAlanKumesi, sayfaIcerigi, type SayfaIcerigi } from "./isaretler"
import type { BaskiAyarlari, BaskiBasvurusu, DerslikYeri, OptikSablon, VeriAnahtari } from "./tipler"
import { adSoyadAyir, ogrenciDegerleri, okulBilgisi, oturumAnahtari, sinifNo } from "./veri"

export type PlanSayfasi = {
  basvuru: BaskiBasvurusu
  sablon: OptikSablon
  degerler: Record<VeriAnahtari, string>
  icerik: SayfaIcerigi
  oturum: string
  /** Derslik sıralamasında öğrencinin dersliği */
  derslik?: DerslikYeri
}

export type Basilamayan = { basvuru: BaskiBasvurusu; neden: string }

export type BaskiPlani = { sayfalar: PlanSayfasi[]; basilamayanlar: Basilamayan[] }

const karsilastir = (a: string, b: string) => a.localeCompare(b, "tr", { numeric: true })

function sirala(liste: BaskiBasvurusu[], siralama: BaskiAyarlari["siralama"]) {
  const anahtar = (b: BaskiBasvurusu) => {
    const { ad, soyad } = adSoyadAyir(b.ogrenciAdSoyad)
    return { okul: okulBilgisi(b.okul).ad, isim: `${soyad} ${ad}` }
  }
  return [...liste].sort((a, b) => {
    const ka = anahtar(a)
    const kb = anahtar(b)
    if (siralama === "okul") {
      const o = karsilastir(ka.okul, kb.okul)
      if (o) return o
    }
    return karsilastir(ka.isim, kb.isim) || karsilastir(a.ogrenciTc, b.ogrenciTc) || karsilastir(a.id, b.id)
  })
}

/**
 * @param derslikler Derslik sıralamasında başvuru id → derslikteki yeri. Derslik sıralamasında
 *   yerleşmemiş öğrenci basılmaz; elle girilen salon ataması kullanılmaz.
 */
export function baskiPlani(
  basvurular: BaskiBasvurusu[],
  ayarlar: BaskiAyarlari,
  sablonlar: OptikSablon[],
  derslikler?: ReadonlyMap<string, DerslikYeri>
): BaskiPlani {
  const derslikSirasi = ayarlar.siralama === "derslik"
  const sablonBul = new Map(sablonlar.map((s) => [s.anahtar, s]))
  const sayfalar: PlanSayfasi[] = []
  const basilamayanlar: Basilamayan[] = []

  const secili = ayarlar.oturumlar.length
    ? basvurular.filter((b) => ayarlar.oturumlar.includes(oturumAnahtari(b)))
    : basvurular

  // oturumlara ayır (oturum sırası: anahtarın kendisi)
  const oturumlar = new Map<string, BaskiBasvurusu[]>()
  for (const b of secili) {
    const k = oturumAnahtari(b)
    oturumlar.set(k, [...(oturumlar.get(k) ?? []), b])
  }
  const oturumSirasi = [...oturumlar.keys()].sort(karsilastir)

  let sinavNo = ayarlar.sinavNo.baslangic
  for (const oturum of oturumSirasi) {
    let liste = sirala(oturumlar.get(oturum)!, ayarlar.siralama)
    if (derslikSirasi) {
      for (const b of liste) if (!derslikler?.has(b.id)) basilamayanlar.push({ basvuru: b, neden: "Dersliğe yerleşmemiş" })
      const yer = (b: BaskiBasvurusu) => derslikler!.get(b.id)!
      liste = liste.filter((b) => derslikler?.has(b.id)).sort((a, b) => yer(a).salonSirasi - yer(b).salonSirasi || yer(a).sira - yer(b).sira)
    }
    const salonlar = ayarlar.salon.aktif && !derslikSirasi ? ayarlar.salon.salonlar.filter((s) => s.ad.trim() && s.kapasite > 0) : []
    let salonIdx = 0
    let siraNo = 0
    let oturumSirasiNo = 0

    for (const b of liste) {
      const sinif = sinifNo(b.ogrenciSinifi)
      const anahtar = ayarlar.sinifSablon[sinif]
      const sablon = anahtar ? sablonBul.get(anahtar) : undefined
      if (!sablon) {
        basilamayanlar.push({
          basvuru: b,
          neden: sinif ? `${sinif}. sınıf için form seçilmedi` : `Sınıf tanınamadı (${b.ogrenciSinifi || "boş"})`,
        })
        continue
      }
      let salon: string | undefined
      let sira: string | undefined
      const salonAtamasi = ayarlar.salon.aktif && !derslikSirasi
      if (salonAtamasi) {
        while (salonIdx < salonlar.length && siraNo >= salonlar[salonIdx]!.kapasite) {
          salonIdx++
          siraNo = 0
        }
        if (salonIdx >= salonlar.length) {
          basilamayanlar.push({ basvuru: b, neden: "Salon kapasitesi yetmedi" })
          continue
        }
        salon = salonlar[salonIdx]!.ad.trim()
        siraNo++
        sira = String(siraNo)
      }

      const derslik = derslikSirasi ? derslikler!.get(b.id) : undefined
      const konum = derslik ? derslik.sira - 1 : salonAtamasi ? siraNo - 1 : oturumSirasiNo
      oturumSirasiNo++
      let kitapcik: string | undefined
      if (ayarlar.kitapcik.tur === "sabit") kitapcik = ayarlar.kitapcik.sabit
      else if (ayarlar.kitapcik.tur === "donusumlu") {
        const l = Array.from(ayarlar.kitapcik.liste.replace(/[^A-Za-z]/g, "").toUpperCase())
        kitapcik = l.length ? l[konum % l.length] : undefined
      }

      const degerler = ogrenciDegerleri(b, {
        sinavNo: ayarlar.sinavNo.tur === "sirali" ? String(sinavNo++) : undefined,
        kitapcik,
        salon,
        sira,
        kurumKodu: ayarlar.kurumKodu,
      })
      const icerik = sayfaIcerigi(sablon, degerler, kapaliAlanKumesi(sablon, ayarlar.kapaliAlanlar))
      if (degerler.tc.length !== 11) icerik.uyarilar.unshift("TC kimlik no 11 hane değil")
      sayfalar.push({ basvuru: b, sablon, degerler, icerik, oturum, derslik })
    }
  }
  return { sayfalar, basilamayanlar }
}

/** Ekranda seçilebilen sınıf düzeyleri */
export const SINIF_DUZEYLERI = ["3", "4", "5", "6", "7", "8", "9", "10", "11"]

/**
 * Tüm listeye göre hazırlanmış planı sınıf düzeyine ve/veya işaretli başvurulara süzer.
 * Numara, salon ve kitapçık değişmez: sınıflar ayrı ayrı basıldığında aynı numara iki kez verilmez.
 */
export function planSuz(plan: BaskiPlani, s: { sinif?: string; idler?: ReadonlySet<string>; salonId?: string }): BaskiPlani {
  if (!s.sinif && !s.idler && !s.salonId) return plan
  const uygun = (x: { basvuru: BaskiBasvurusu }) =>
    (!s.sinif || sinifNo(x.basvuru.ogrenciSinifi) === s.sinif) && (!s.idler || s.idler.has(x.basvuru.id))
  return {
    sayfalar: plan.sayfalar.filter((x) => uygun(x) && (!s.salonId || x.derslik?.salonId === s.salonId)),
    basilamayanlar: s.salonId ? [] : plan.basilamayanlar.filter(uygun),
  }
}

export type DerslikPaketi = { salonId: string; salonAd: string; oturum: string; sayfa: number; ilk: number }

/** Derslik sıralamasındaki plan: her derslik bir poşet (ilk: plandaki ilk sayfanın sırası, 0'dan) */
export function derslikPaketleri(plan: BaskiPlani): DerslikPaketi[] {
  const out: DerslikPaketi[] = []
  plan.sayfalar.forEach((s, i) => {
    if (!s.derslik) return
    const son = out[out.length - 1]
    if (son?.salonId === s.derslik.salonId) son.sayfa++
    else out.push({ salonId: s.derslik.salonId, salonAd: s.derslik.salonAd, oturum: s.oturum, sayfa: 1, ilk: i })
  })
  return out
}
