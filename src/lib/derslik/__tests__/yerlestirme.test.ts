import { bosSira, yerlestir, type YerlesimOgrencisi, type YerlesimSalonu } from "../yerlestirme"

const assert = (c: unknown, m: string) => {
  if (!c) throw new Error(m)
}
let no = 0
const uret = (dagilim: Record<string, number>): YerlesimOgrencisi[] =>
  Object.entries(dagilim).flatMap(([sinif, n]) =>
    Array.from({ length: n }, () => ({ id: `o${++no}`, adSoyad: `Öğrenci ${(no * 7919) % 997}`, sinif, basvuruZamani: no }))
  )
const salonlar = (...k: number[]): YerlesimSalonu[] => k.map((kontenjan, i) => ({ id: `s${i + 1}`, kontenjan, dolu: [] }))

function denetle(s: YerlesimSalonu[], o: YerlesimOgrencisi[], ad: string) {
  const r = yerlestir(s, o)
  const kapasite = s.reduce((t, x) => t + Math.max(0, x.kontenjan - x.dolu.length), 0)
  assert(r.atamalar.length === Math.min(kapasite, o.length), `${ad}: yerleşen ${r.atamalar.length}`)
  assert(r.atamalar.length + r.acikta.length === o.length, `${ad}: kayıp öğrenci`)
  assert(new Set(r.atamalar.map((a) => a.basvuruId)).size === r.atamalar.length, `${ad}: aynı öğrenci iki kez`)
  for (const x of s) {
    const siralar = [...x.dolu.map((d) => d.sira), ...r.atamalar.filter((a) => a.salonId === x.id).map((a) => a.sira)]
    assert(new Set(siralar).size === siralar.length, `${ad}: aynı sıra iki kez`)
    assert(siralar.length <= Math.max(x.kontenjan, x.dolu.length), `${ad}: kontenjan aşıldı`)
  }
  assert(JSON.stringify(yerlestir(s, [...o].reverse())) === JSON.stringify(r), `${ad}: girdi sırasına bağlı`)
  return r
}
const sinifOf = (o: YerlesimOgrencisi[]) => new Map(o.map((x) => [x.id, x.sinif]))

// Cumartesi 13.30'un gerçek dağılımı: 284 öğrenci, 15 derslik × 20
const cumartesi = uret({ "3": 6, "4": 190, "5": 27, "6": 15, "7": 27, "8": 6, "9": 11, "10": 2 })
const r1 = denetle(salonlar(...Array(15).fill(20)), cumartesi, "cumartesi")
const m = sinifOf(cumartesi)
const duzeyler = (id: string) => new Set(r1.atamalar.filter((a) => a.salonId === id).map((a) => m.get(a.basvuruId)))
const tek = Array.from({ length: 15 }, (_, i) => duzeyler(`s${i + 1}`).size).filter((n) => n === 1).length
assert(tek >= 11, `tek düzeyli derslik sayısı: ${tek}`)
assert(r1.acikta.length === 0, "hepsi sığar")

// yer yetmezse en son başvuranlar açıkta
const o2 = uret({ "4": 10, "5": 10 })
const r2 = denetle(salonlar(8, 7), o2, "yetersiz")
assert(JSON.stringify(r2.acikta) === JSON.stringify(o2.slice(15).map((o) => o.id)), "son başvuranlar açıkta")

// tamamlama: dolu sıralar korunur, aynı düzeyin yanına gider
const r3 = denetle(
  [
    { id: "a", kontenjan: 5, dolu: [{ sira: 1, sinif: "7" }, { sira: 3, sinif: "7" }] },
    { id: "b", kontenjan: 5, dolu: [{ sira: 1, sinif: "4" }] },
    { id: "c", kontenjan: 5, dolu: [] },
  ],
  uret({ "4": 2, "7": 1 }),
  "tamamla"
)
assert(r3.atamalar.filter((a) => a.salonId === "b").map((a) => a.sira).join() === "2,3", "4'ler b'ye")
assert(r3.atamalar.find((a) => a.salonId === "a")?.sira === 2, "7. sınıf boş sıraya")

// farklı kontenjanlar ve uç durumlar
for (let t = 0; t < 200; t++) {
  const k = Array.from({ length: 1 + (t % 9) }, (_, i) => 5 + ((t * 13 + i * 7) % 26))
  denetle(salonlar(...k), uret({ "3": t % 8, "4": (t * 5) % 90, "5": (t * 3) % 31, "8": t % 4, "": t % 3 }), `rastgele ${t}`)
}
denetle([], uret({ "4": 3 }), "salon yok")
denetle(salonlar(20), [], "öğrenci yok")
assert(bosSira(3, [1, 3]) === 2 && bosSira(2, [1, 2]) === null && bosSira(1, []) === 1, "boş sıra")
console.log("derslik yerleştirme testleri geçti")
