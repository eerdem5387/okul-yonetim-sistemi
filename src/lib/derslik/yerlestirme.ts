/**
 * Sınav dersliklerine otomatik yerleştirme (saf fonksiyon, veritabanısız).
 *
 * Kurallar:
 *  - Yerleşmiş öğrenciler yerinden oynamaz; yalnızca boş yerler doldurulur.
 *  - Aynı sınıf düzeyi aynı dersliklerde toplanır; yalnızca artanlar karışır.
 *  - Kontenjan yetmezse en son başvuranlar açıkta kalır.
 *  - Aynı girdi her seferinde aynı sonucu verir.
 */

export type YerlesimSalonu = {
  id: string
  kontenjan: number
  /** Hâlihazırda dolu sıralar */
  dolu: { sira: number; sinif: string }[]
}

export type YerlesimOgrencisi = { id: string; adSoyad: string; sinif: string; basvuruZamani: number }

export type YerlesimSonucu = {
  atamalar: { basvuruId: string; salonId: string; sira: number }[]
  /** Kontenjan yetmediği için yerleşemeyenler */
  acikta: string[]
}

const isimSirasi = (a: YerlesimOgrencisi, b: YerlesimOgrencisi) =>
  a.adSoyad.localeCompare(b.adSoyad, "tr") || a.id.localeCompare(b.id)

/** Düzey sayısı; okunamayan sınıf en sona */
const duzey = (s: string) => Number(s) || 99

export function yerlestir(salonlar: YerlesimSalonu[], ogrenciler: YerlesimOgrencisi[]): YerlesimSonucu {
  const s = salonlar.map((x) => {
    const siniflar = new Set(x.dolu.map((d) => d.sinif))
    return { id: x.id, bos: Math.max(0, x.kontenjan - x.dolu.length), siniflar, yeni: [] as YerlesimOgrencisi[], kaynak: x }
  })
  const bosToplam = s.reduce((t, x) => t + x.bos, 0)

  // Yer yetmiyorsa önce başvuran önce yerleşir
  const sirali = [...ogrenciler].sort((a, b) => a.basvuruZamani - b.basvuruZamani || a.id.localeCompare(b.id))
  const acikta = sirali.slice(bosToplam).map((o) => o.id)
  const gruplar = new Map<string, YerlesimOgrencisi[]>()
  for (const o of sirali.slice(0, bosToplam)) gruplar.set(o.sinif, [...(gruplar.get(o.sinif) ?? []), o])
  for (const g of gruplar.values()) g.sort(isimSirasi)
  const duzeyler = [...gruplar.keys()].sort((a, b) => duzey(a) - duzey(b) || a.localeCompare(b))

  const koy = (salon: (typeof s)[number], sinif: string, adet: number) => {
    const alinan = gruplar.get(sinif)!.splice(0, adet)
    salon.yeni.push(...alinan)
    salon.bos -= alinan.length
    if (alinan.length) salon.siniflar.add(sinif)
  }

  // 1) Bu düzeyin zaten bulunduğu salonlardaki boşluklar (önce yalnızca bu düzeyin olduğu salonlar)
  for (const d of duzeyler) {
    const uygun = s.filter((x) => x.bos > 0 && x.siniflar.has(d)).sort((a, b) => a.siniflar.size - b.siniflar.size)
    for (const x of uygun) koy(x, d, x.bos)
  }
  // 2) Tek düzeyle tamamen dolabilen boş salonlar
  for (const d of duzeyler)
    for (const x of s)
      if (x.siniflar.size === 0 && x.bos > 0 && x.bos <= gruplar.get(d)!.length) koy(x, d, x.bos)
  // 3) Artanlar: büyük gruptan başlayarak önce boş salona, yoksa en yakın düzeyin yanına, sığmazsa bölünerek
  const artanlar = duzeyler.filter((d) => gruplar.get(d)!.length > 0)
  artanlar.sort((a, b) => gruplar.get(b)!.length - gruplar.get(a)!.length || duzey(a) - duzey(b))
  for (const d of artanlar) {
    while (gruplar.get(d)!.length > 0) {
      const n = gruplar.get(d)!.length
      const uzaklik = (x: (typeof s)[number]) => Math.min(...[...x.siniflar].map((k) => Math.abs(duzey(k) - duzey(d))))
      const bosSalon = s.filter((x) => x.siniflar.size === 0 && x.bos >= n).sort((a, b) => a.bos - b.bos)[0]
      const karisik = s
        .filter((x) => x.siniflar.size > 0 && x.bos >= n)
        .sort((a, b) => uzaklik(a) - uzaklik(b) || a.bos - b.bos)[0]
      const parca = s.filter((x) => x.bos > 0).sort((a, b) => b.bos - a.bos)[0]
      const hedef = bosSalon ?? karisik ?? parca
      if (!hedef) break // bosToplam ile sınırlandığı için olmaz
      koy(hedef, d, hedef.bos)
    }
  }

  // Sıra numaraları: salonda düzey, sonra isim sırası; en küçük boş numaradan
  const atamalar: YerlesimSonucu["atamalar"] = []
  for (const x of s) {
    const dolu = new Set(x.kaynak.dolu.map((d) => d.sira))
    let no = 1
    for (const o of x.yeni.sort((a, b) => duzey(a.sinif) - duzey(b.sinif) || isimSirasi(a, b))) {
      while (dolu.has(no)) no++
      atamalar.push({ basvuruId: o.id, salonId: x.id, sira: no })
      dolu.add(no)
    }
  }
  return { atamalar, acikta }
}

/** Salondaki en küçük boş sıra; salon doluysa null */
export function bosSira(kontenjan: number, dolu: readonly number[]): number | null {
  if (dolu.length >= kontenjan) return null
  const k = new Set(dolu)
  let no = 1
  while (k.has(no)) no++
  return no
}
