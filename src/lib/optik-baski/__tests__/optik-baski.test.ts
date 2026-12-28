import { EYOTEK_TURTEK_201, OZDEBIR_LGS_5_8 } from "../hazir-sablonlar"
import { alanIcerigi, kodlanacakDizi } from "../isaretler"
import { PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib"
import { readFileSync } from "node:fs"
import { baskiPdfOlustur } from "../pdf"
import { ondalikOku } from "../ondalik"
import { profilTemizle } from "../sunucu"
import { baskiPlani, derslikPaketleri, planSuz } from "../plan"
import { VARSAYILAN_AYARLAR, type BaloncukAlani, type BaskiBasvurusu, type OptikSablon } from "../tipler"
import { adSoyadAyir, ogrenciDegerleri, sinifNo, telefon10 } from "../veri"

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}
const esit = (a: unknown, b: unknown, msg: string) =>
  assert(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`)

const sablonlar: OptikSablon[] = [EYOTEK_TURTEK_201, OZDEBIR_LGS_5_8].map((s, i) => ({ ...s, id: `s${i}`, aktif: true, sistem: true }))
const alan = (s: OptikSablon, id: string) => s.alanlar.find((a) => a.id === id) as BaloncukAlani

function basvuru(i: number, ek: Partial<BaskiBasvurusu> = {}): BaskiBasvurusu {
  return {
    id: `b${i}`,
    ogrenciAdSoyad: `Öğrenci${String.fromCharCode(65 + i)} Yılmaz`,
    ogrenciTc: `1000000000${i % 10}`,
    okul: "Rize - Merkez - Atatürk Ortaokulu",
    ogrenciSinifi: "5. Sınıf",
    ogrenciSube: "A",
    sinavGunu: "9 Ocak - Cumartesi",
    oturum: "1. Oturum - 09.30",
    babaCepTel: "0532 111 22 33",
    ...ek,
  }
}

// veri
esit(adSoyadAyir("  ali   kemal  yılmaz "), { ad: "ali kemal", soyad: "yılmaz" }, "ad soyad ayır")
esit(adSoyadAyir("Ayşe"), { ad: "Ayşe", soyad: "" }, "tek kelime")
esit(sinifNo("4. Sınıf"), "4", "sınıf no")
esit(sinifNo("11. Sınıf"), "11", "sınıf 11")
esit(telefon10("+90 (532) 111 22 33"), "5321112233", "telefon 90")
esit(telefon10("05321112233"), "5321112233", "telefon 0")
esit(telefon10("123"), "", "kısa telefon")
const d = ogrenciDegerleri(basvuru(0, { ogrenciAdSoyad: "şule irem çiçek", ogrenciSube: "Belirtilmedi" }))
esit([d.ad, d.soyad, d.soyadAd, d.sube, d.ilceIl, d.okul], ["ŞULE İREM", "ÇİÇEK", "ÇİÇEK ŞULE İREM", "", "Merkez / Rize", "Atatürk Ortaokulu"], "değerler")

// kodlama
const ad = alan(sablonlar[0]!, "ad")
esit(kodlanacakDizi(ad, "ŞULE İREM").karakterler.join(""), "ŞULE İREM", "boşluklu ad")
const uzun = kodlanacakDizi(ad, "MUHAMMED EMİN")
assert(uzun.karakterler.length === 10 && uzun.uyarilar.length === 1, "uzun ad kesilir ve uyarılır")
const no = alan(sablonlar[0]!, "ogrenciNo")
esit(kodlanacakDizi(no, "42").karakterler.join(""), "00042", "sağa yaslı, sıfır dolgulu")
const sube = alan(sablonlar[1]!, "sube")
const gsube = kodlanacakDizi(sube, "Ğ")
esit(gsube.karakterler, ["G"], "Ğ yerine G")
assert(gsube.uyarilar.length === 1, "yedek harf uyarısı")
const q = kodlanacakDizi(ad, "QUEEN")
esit(q.karakterler.join(""), "KUEEN", "Q yerine K")

// konum: TC'nin 3. hanesi 7 → ilk + 2·karakter + 7·seçenek
const tc = alan(sablonlar[0]!, "tc")
const tcd = alanIcerigi(tc, "12745678901").daireler
assert(tcd.length === 11, "11 daire")
assert(Math.abs(tcd[2]!.x - (tc.ilk.x + 2 * tc.karakterAdim.x)) < 1e-9, "x konumu")
assert(Math.abs(tcd[2]!.y - (tc.ilk.y + 7 * tc.secenekAdim.y)) < 1e-9, "y konumu")
const kit = alanIcerigi(alan(sablonlar[0]!, "kitapcik"), "C").daireler
assert(Math.abs(kit[0]!.x - (118.83 + 2 * 4.242)) < 1e-9 && kit[0]!.y === 66.04, "kitapçık yatay")
// tüm daireler sayfa içinde
for (const s of sablonlar)
  for (const a of s.alanlar)
    if (a.tur === "baloncuk") {
      const son = { x: a.ilk.x + a.karakterAdim.x * (a.karakterSayisi - 1) + a.secenekAdim.x * (Array.from(a.secenekler).length - 1), y: a.ilk.y + a.karakterAdim.y * (a.karakterSayisi - 1) + a.secenekAdim.y * (Array.from(a.secenekler).length - 1) }
      assert(son.x > 5 && son.x < 205 && son.y > 5 && son.y < 292, `${s.anahtar}/${a.id} sayfa dışında`)
    }

// plan
const liste = [
  basvuru(0),
  basvuru(1, { ogrenciSinifi: "4. Sınıf" }),
  basvuru(2, { ogrenciSinifi: "10. Sınıf" }),
  basvuru(3, { okul: "Rize - Merkez - Ziya Gökalp Ortaokulu" }),
  basvuru(4, { oturum: "2. Oturum - 13.30" }),
  basvuru(5),
]
const ayar = {
  ...VARSAYILAN_AYARLAR,
  sinifSablon: { "4": EYOTEK_TURTEK_201.anahtar, "5": OZDEBIR_LGS_5_8.anahtar },
  kitapcik: { tur: "donusumlu" as const, sabit: "A", liste: "AB" },
  sinavNo: { tur: "sirali" as const, baslangic: 101 },
  salon: { aktif: true, salonlar: [{ ad: "S1", kapasite: 2 }, { ad: "S2", kapasite: 1 }] },
}
const plan = baskiPlani(liste, ayar, sablonlar)
esit(
  plan.basilamayanlar.map((b) => [b.basvuru.id, b.neden]),
  [
    ["b2", "10. sınıf için form seçilmedi"],
    ["b3", "Salon kapasitesi yetmedi"],
  ],
  "basılamayanlar"
)
esit(plan.sayfalar.map((s) => s.basvuru.id), ["b0", "b1", "b5", "b4"], "sıra: oturum → okul → isim")
esit(plan.sayfalar.map((s) => s.degerler.salonSira), ["S1 / 1", "S1 / 2", "S2 / 1", "S1 / 1"], "salon / sıra (oturum başına sıfırlanır)")
esit(plan.sayfalar.map((s) => s.degerler.sinavNo), ["101", "102", "103", "104"], "sınav no")
esit(plan.sayfalar.map((s) => s.degerler.kitapcik), ["A", "B", "A", "A"], "kitapçık salon içinde dönüşümlü")
esit(plan.sayfalar.map((s) => s.sablon.anahtar), ["ozdebir-lgs-5-8", "eyotek-turtek-201", "ozdebir-lgs-5-8", "ozdebir-lgs-5-8"], "sınıfa göre form")
esit(plan.sayfalar[0]!.icerik.uyarilar, [], "uyarı yok")

// aynı girdi → aynı plan
const plan2 = baskiPlani([...liste].reverse(), ayar, sablonlar)
esit(plan2.sayfalar.map((s) => [s.basvuru.id, s.degerler.sinavNo]), plan.sayfalar.map((s) => [s.basvuru.id, s.degerler.sinavNo]), "deterministik")

// sınıf düzeyi süzme: numara ve salon tüm listedeki hâliyle kalır
esit(planSuz(plan, { sinif: "4" }).sayfalar.map((s) => [s.basvuru.id, s.degerler.sinavNo, s.degerler.salonSira]), [["b1", "102", "S1 / 2"]], "4. sınıf")
esit(planSuz(plan, { sinif: "5" }).sayfalar.map((s) => s.degerler.sinavNo), ["101", "103", "104"], "5. sınıf")
esit(planSuz(plan, { sinif: "10" }).basilamayanlar.map((b) => b.basvuru.id), ["b2"], "10. sınıf basılamaz")
esit(planSuz(plan, { sinif: "5", idler: new Set(["b1", "b5"]) }).sayfalar.map((s) => s.basvuru.id), ["b5"], "sınıf + işaretli")
esit(planSuz(plan, {}).sayfalar.length, plan.sayfalar.length, "süzgeç yok")

// kapalı alan: cinsiyet varsayılan kapalı, kitapçık ayardan kapatılabilir
const kapali = baskiPlani([basvuru(0)], { ...ayar, salon: { aktif: false, salonlar: [] }, kapaliAlanlar: { "ozdebir-lgs-5-8": ["kitapcik", "soyadAd"] } }, sablonlar)
const daireSayisi = kapali.sayfalar[0]!.icerik.daireler.length
const tam = baskiPlani([basvuru(0)], { ...ayar, salon: { aktif: false, salonlar: [] } }, sablonlar).sayfalar[0]!.icerik.daireler.length
assert(tam - daireSayisi === 1 + "YILMAZ ÖĞRENCİA".replace(/ /g, "").length, `kapalı alanlar: ${tam} - ${daireSayisi}`)

// telefon: anne esas, yoksa/geçersizse baba; Eyotek'te varsayılan basılır
const telefon = (ek: Partial<BaskiBasvurusu>) => ogrenciDegerleri(basvuru(0, ek)).veliTel
esit(telefon({ anneCepTel: "0505 444 55 66" }), "5054445566", "anne telefonu esas")
esit(telefon({ anneCepTel: "123" }), "5321112233", "anne geçersizse baba")
const telSayfa = baskiPlani([basvuru(1, { ogrenciSinifi: "4. Sınıf", anneCepTel: "0505 444 55 66" })], { ...ayar, salon: { aktif: false, salonlar: [] } }, sablonlar).sayfalar[0]!
for (const t of alanIcerigi(alan(sablonlar[0]!, "telefon"), "5054445566").daireler)
  assert(telSayfa.icerik.daireler.some((x) => x.x === t.x && x.y === t.y), "telefon varsayılan olarak basılır")

console.log("optik-baski testleri geçti")

// derslik sıralaması: yerleştirme sırasıyla basılır, yerleşmeyen basılmaz, elle salon kullanılmaz
{
  const ogr = [0, 1, 2, 3].map((i) => basvuru(i, { ogrenciSinifi: "5. Sınıf" }))
  const yer = (salonId: string, salonSirasi: number, sira: number) => ({ salonId, salonAd: salonId, salonSirasi, sira })
  const yerler = new Map([
    [ogr[2]!.id, yer("B", 2, 1)],
    [ogr[0]!.id, yer("A", 1, 2)],
    [ogr[3]!.id, yer("A", 1, 1)],
  ])
  const d = baskiPlani(ogr, { ...ayar, siralama: "derslik", kitapcik: { tur: "donusumlu", sabit: "A", liste: "AB" } }, sablonlar, yerler)
  esit(d.sayfalar.map((s) => s.basvuru.id).join(), [ogr[3], ogr[0], ogr[2]].map((b) => b!.id).join(), "derslik ve sıra düzeni")
  esit(d.basilamayanlar.map((x) => x.neden).join(), "Dersliğe yerleşmemiş", "yerleşmeyen basılmaz")
  esit(d.sayfalar.map((s) => s.degerler.kitapcik).join(), "A,B,A", "kitapçık derslikteki sıraya göre")
  esit(d.sayfalar.map((s) => s.degerler.salon).join(), ",,", "derslik forma kodlanmaz")
  esit(derslikPaketleri(d).map((p) => `${p.salonId}:${p.sayfa}:${p.ilk}`).join(), "A:2:0,B:1:2", "derslik paketleri")
  esit(planSuz(d, { salonId: "A" }).sayfalar.length, 2, "tek derslik süzme")
  esit(planSuz(d, { salonId: "A", sinif: "4" }).sayfalar.length, 0, "derslik + sınıf süzme")
}
console.log("derslik sıralaması testleri geçti")

/** Üretilen PDF'teki daire merkezleri (mm, form koordinatı) */
async function pdfDaireleri(alanKaydirma?: Record<string, number>) {
  const s = sablonlar[0]!
  const degerler: Record<string, string> = { ad: "ALİ", soyad: "YILMAZ", tc: "12345678901", telefon: "5321234567", sinif: "4", sube: "B" }
  const daireler = Object.entries(degerler).flatMap(([id, d]) => alanIcerigi(alan(s, id), d).daireler)
  const f = readFileSync("public/fonts/Inter-Medium.ttf")
  const bytes = await baskiPdfOlustur([{ sablon: s, daireler, yazilar: [] }], {
    fontBytes: f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer,
    profil: { ad: "t", kaydirmaXMm: -6.3, kaydirmaYMm: -4, olcekX: 1.043, olcekY: 1.04, alanKaydirma },
  })
  const doc = await PDFDocument.load(bytes)
  const icerik = doc.context
    .enumerateIndirectObjects()
    .flatMap(([, o]) => (o instanceof PDFRawStream && !o.dict.toString().includes("/Length1") && !o.dict.toString().includes("/Type") ? [Buffer.from(decodePDFRawStream(o).decode()).toString("latin1")] : []))
    .find((x) => x.includes("1.043 0 0 1.04"))!
  // Her daire "x y m" ile sol ucundan başlar
  const ilk = [...icerik.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) cm\s+1 0 0 1 0 0 cm|([\d.-]+) ([\d.-]+) m\b/g)].map((m) => [Number(m[1] ?? m[3]) * (25.4 / 72), Number(m[2] ?? m[4]) * (25.4 / 72)])
  return { daireler, ilk }
}

async function alanKaydirmaTesti() {
  const E = "eyotek-turtek-201"
  const once = await pdfDaireleri()
  const sonra = await pdfDaireleri({ [`${E}:soyad`]: 1, [`${E}:telefon`]: 1, [`${E}:sinif`]: 1, [`${E}:sube`]: 1, "ozdebir-lgs-5-8:tc": 1 })
  esit(once.ilk.length, once.daireler.length, "PDF'teki daire sayısı")
  once.daireler.forEach((d, i) => {
    const beklenen = d.alan === "ad" || d.alan === "tc" ? 0 : 1
    assert(Math.abs(sonra.ilk[i]![0]! - once.ilk[i]![0]! - beklenen) < 1e-6, `${d.alan} yatay ${beklenen} mm`)
    assert(sonra.ilk[i]![1] === once.ilk[i]![1], `${d.alan} dikey değişmez`)
  })
  // Dikey: yalnızca soyad 0,5 mm aşağı (PDF ekseninde y azalır), yatayı ve diğer alanlar aynı
  const dikey = await pdfDaireleri({ [`${E}:soyad:y`]: 0.5 })
  once.daireler.forEach((d, i) => {
    assert(Math.abs(once.ilk[i]![1]! - dikey.ilk[i]![1]! - (d.alan === "soyad" ? 0.5 : 0)) < 1e-6, `${d.alan} dikey kaydırma`)
    assert(dikey.ilk[i]![0] === once.ilk[i]![0], `${d.alan} yatay değişmez`)
  })
  esit(profilTemizle({ ad: "x", alanKaydirma: { "a:b:y": 0.5, "a:b:z": 1 } })?.alanKaydirma, { "a:b:y": 0.5 }, "dikey anahtar")
  esit(profilTemizle({ ad: "x", alanKaydirma: { "a:b": 1, "a:c": 0, kotu: 2, "a:d": 99 } })?.alanKaydirma, { "a:b": 1, "a:d": 4 }, "alan kaydırma temizleme")
  assert(!("alanKaydirma" in profilTemizle({ ad: "x" })!), "gönderilmeyen alan kaydırma korunur")
  console.log("alan kaydırma testleri geçti")
}
alanKaydirmaTesti().catch((e) => {
  console.error(e)
  process.exit(1)
})

esit(["0,5", "0.5", "-0,5", "−0.5", ".5", "3."].map(ondalikOku), [0.5, 0.5, -0.5, -0.5, 0.5, 3], "ondalık yazım")
esit(["", "-", "0,5,1", "abc"].map(ondalikOku), [null, null, null, null], "geçersiz ondalık")
