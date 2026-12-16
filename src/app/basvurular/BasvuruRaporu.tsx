"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { BarChart3, Download, FileSpreadsheet, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AKTIF_BURSLULUK_DONEM, AKTIF_OTURUMLAR, donemEtiketi, sinavOturumuEtiketi } from "@/lib/bursluluk"
import { SinifOkulSutunGrafigi } from "./SinifOkulSutunGrafigi"
import { araliktakiler, bugunAnahtari, gunAnahtari, okulParcala, raporExceliIndir } from "./raporExcel"

/** Raporun ihtiyaç duyduğu başvuru alanları */
export type RaporBasvuru = {
  id: string
  okul: string
  ogrenciSinifi: string
  sinavGunu: string
  oturum?: string
  createdAt: string
}

const SINIFLAR = [3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => `${n}. Sınıf`)

/** Sınıf düzeyi, kademeye göre (3 kategori: her çiftte renk körlüğüne dayanıklı) */
const KADEMELER = [
  { ad: "İlkokul", siniflar: ["3. Sınıf", "4. Sınıf"], renk: "#257de0" },
  { ad: "Ortaokul", siniflar: ["5. Sınıf", "6. Sınıf", "7. Sınıf", "8. Sınıf"], renk: "#f47230" },
  { ad: "Lise", siniflar: ["9. Sınıf", "10. Sınıf", "11. Sınıf"], renk: "#00b894" },
] as const

/** Isı haritası: tek renk (mavi), açıktan koyuya */
const RAMPA = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]
const MAVI = "#257de0"

function rampaRengi(deger: number, enBuyuk: number): { bg: string; fg: string } {
  if (deger <= 0) return { bg: "transparent", fg: "#9ca3af" }
  const i = enBuyuk <= 1 ? 3 : Math.min(RAMPA.length - 1, Math.floor(((deger - 1) / (enBuyuk - 1)) * (RAMPA.length - 1) + 0.0001))
  return { bg: RAMPA[i], fg: i >= 3 ? "#ffffff" : "#0e3d7e" }
}

const gunEtiketi = (k: string) => {
  const [y, m, d] = k.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" })
}

type Ipucu = { x: number; y: number; alt: number; baslik: string; satirlar: string[] } | null

export function RaporButonu({ onClick }: { onClick: () => void }) {
  return (
    <Button
      onClick={onClick}
      variant="outline"
      size="sm"
      className="border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-xs sm:text-sm w-full sm:w-auto justify-center"
    >
      <BarChart3 className="h-3 w-3 sm:h-4 sm:w-4 mr-2" />
      Detaylı Rapor
    </Button>
  )
}

export function BasvuruRaporu({
  basvurular,
  donem,
  onClose,
}: {
  basvurular: RaporBasvuru[]
  donem: string
  onClose: () => void
}) {
  const [ilce, setIlce] = useState("")
  const [oturum, setOturum] = useState("")
  const [sinif, setSinif] = useState("")
  const [tumOkullar, setTumOkullar] = useState(false)
  const [ipucu, setIpucu] = useState<Ipucu>(null)
  const kapatRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const onceki = document.body.style.overflow
    document.body.style.overflow = "hidden"
    kapatRef.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", esc)
    return () => {
      document.body.style.overflow = onceki
      document.removeEventListener("keydown", esc)
    }
  }, [onClose])

  const aktifDonem = donem === AKTIF_BURSLULUK_DONEM
  const ilceler = useMemo(
    () => [...new Set(basvurular.map((b) => okulParcala(b.okul).ilce))].sort((a, b) => a.localeCompare(b, "tr")),
    [basvurular]
  )

  const secili = useMemo(
    () =>
      basvurular.filter((b) => {
        if (ilce && okulParcala(b.okul).ilce !== ilce) return false
        if (sinif && b.ogrenciSinifi !== sinif) return false
        if (oturum) {
          const o = AKTIF_OTURUMLAR.find((x) => x.key === oturum)
          if (!o || b.sinavGunu !== o.gun || b.oturum !== o.oturum) return false
        }
        return true
      }),
    [basvurular, ilce, oturum, sinif]
  )

  const okullar = useMemo(() => {
    const m = new Map<string, { okul: string; ilce: string; ad: string; toplam: number; sinif: Record<string, number> }>()
    for (const b of secili) {
      const anahtar = b.okul || "Belirtilmedi"
      let s = m.get(anahtar)
      if (!s) {
        s = { okul: anahtar, ...okulParcala(anahtar), toplam: 0, sinif: {} }
        m.set(anahtar, s)
      }
      s.toplam++
      s.sinif[b.ogrenciSinifi] = (s.sinif[b.ogrenciSinifi] ?? 0) + 1
    }
    return [...m.values()].sort((a, b) => b.toplam - a.toplam || a.ad.localeCompare(b.ad, "tr"))
  }, [secili])

  const gorunenOkullar = tumOkullar ? okullar : okullar.slice(0, 20)
  const sutunlar = sinif ? [sinif] : SINIFLAR
  const enBuyukHucre = Math.max(1, ...okullar.flatMap((o) => sutunlar.map((s) => o.sinif[s] ?? 0)))
  const sinifToplam = (s: string) => secili.filter((b) => b.ogrenciSinifi === s).length
  const enBuyukOkul = Math.max(1, ...okullar.map((o) => o.toplam))

  const ilceDagilimi = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of secili) {
      const k = okulParcala(b.okul).ilce
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [secili])

  const gunluk = useMemo(() => {
    if (secili.length === 0) return [] as Array<[string, number]>
    const m = new Map<string, number>()
    for (const b of secili) {
      const k = gunAnahtari(b.createdAt)
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    const anahtarlar = [...m.keys()].sort()
    const out: Array<[string, number]> = []
    const bas = new Date(anahtarlar[0] + "T00:00:00Z")
    const son = new Date(anahtarlar[anahtarlar.length - 1] + "T00:00:00Z")
    for (let d = bas; d <= son; d = new Date(d.getTime() + 86400000)) {
      const k = d.toISOString().slice(0, 10)
      out.push([k, m.get(k) ?? 0])
    }
    return out
  }, [secili])
  const enBuyukGun = Math.max(1, ...gunluk.map(([, n]) => n))

  const goster = (e: React.MouseEvent | React.FocusEvent, baslik: string, satirlar: string[]) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setIpucu({ x: r.left + r.width / 2, y: r.top, alt: r.bottom, baslik, satirlar })
  }
  const gizle = () => setIpucu(null)

  const filtreVar = Boolean(ilce || oturum || sinif)
  const enCokOkul = okullar[0]

  // Excel: varsayılan aralık ilk başvuru gününden bugüne
  const bugun = bugunAnahtari()
  const ilkGun = useMemo(
    () => basvurular.reduce((en, b) => { const g = gunAnahtari(b.createdAt); return !en || g < en ? g : en }, "") || bugun,
    [basvurular, bugun]
  )
  const [excelAcik, setExcelAcik] = useState(false)
  const [excelBas, setExcelBas] = useState("")
  const [excelBit, setExcelBit] = useState("")
  const [excelHazirlaniyor, setExcelHazirlaniyor] = useState(false)
  const [excelHata, setExcelHata] = useState("")
  useEffect(() => {
    if (excelAcik) {
      setExcelBas(ilkGun)
      setExcelBit(bugun)
      setExcelHata("")
    }
  }, [excelAcik, ilkGun, bugun])
  const excelSayisi = excelBas && excelBit ? araliktakiler(secili, excelBas, excelBit).length : 0

  const excelIndir = async () => {
    setExcelHazirlaniyor(true)
    setExcelHata("")
    try {
      const o = oturum ? AKTIF_OTURUMLAR.find((x) => x.key === oturum) : undefined
      const filtreler = [
        ilce ? `İlçe: ${ilce}` : "",
        o ? `Oturum: ${sinavOturumuEtiketi(o.gun, o.oturum)}` : "",
        sinif ? `Sınıf: ${sinif}` : "",
      ].filter(Boolean)
      await raporExceliIndir({
        basvurular: secili,
        siniflar: sutunlar,
        donemEtiket: donemEtiketi(donem),
        baslangic: excelBas,
        bitis: excelBit,
        filtreAciklama: filtreler.length ? filtreler.join(" · ") : "Tüm ilçe, oturum ve sınıflar",
      })
    } catch (e) {
      console.error("Excel oluşturulamadı", e)
      setExcelHata("Excel dosyası oluşturulamadı. Lütfen tekrar deneyin.")
    } finally {
      setExcelHazirlaniyor(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-stretch justify-center bg-black/50 sm:p-4" role="dialog" aria-modal="true" aria-label="Detaylı başvuru raporu">
      <div className="flex h-full w-full max-w-[1400px] flex-col overflow-hidden bg-slate-50 sm:rounded-xl sm:shadow-2xl">
        {/* Başlık */}
        <div className="flex items-start justify-between gap-3 border-b bg-white px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900 sm:text-xl">Detaylı Başvuru Raporu</h2>
            <p className="text-xs text-gray-500 sm:text-sm">{donemEtiketi(donem)} dönemi · {basvurular.length} başvuru</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setExcelAcik((v) => !v)}
              aria-expanded={excelAcik}
              className="border-green-600 text-green-700 hover:bg-green-50"
            >
              <FileSpreadsheet className="mr-1.5 h-4 w-4" />
              Excel İndir
            </Button>
            <Button ref={kapatRef} type="button" variant="outline" size="sm" onClick={onClose} aria-label="Raporu kapat">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Excel: tarih aralığı seçimi */}
        {excelAcik ? (
          <div className="border-b bg-green-50/60 px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-medium text-gray-700">
                Başlangıç
                <input
                  type="date"
                  value={excelBas}
                  min={ilkGun}
                  max={excelBit}
                  onChange={(e) => setExcelBas(e.target.value)}
                  className="mt-1 block h-9 w-auto rounded-lg border border-gray-300 bg-white px-3 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-gray-700">
                Bitiş
                <input
                  type="date"
                  value={excelBit}
                  min={excelBas}
                  max={bugun}
                  onChange={(e) => setExcelBit(e.target.value)}
                  className="mt-1 block h-9 w-auto rounded-lg border border-gray-300 bg-white px-3 text-sm"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setExcelBas(ilkGun)
                  setExcelBit(bugun)
                }}
                className="h-9 rounded-lg px-3 text-sm text-blue-700 hover:bg-blue-50"
              >
                Başvuru başlangıcından bugüne
              </button>
              <Button
                type="button"
                size="sm"
                disabled={excelHazirlaniyor || !excelBas || !excelBit || excelBas > excelBit || excelSayisi === 0}
                onClick={excelIndir}
                className="h-9 bg-green-600 text-white hover:bg-green-700"
              >
                <Download className="mr-1.5 h-4 w-4" />
                {excelHazirlaniyor ? "Hazırlanıyor…" : `İndir (${excelSayisi} başvuru)`}
              </Button>
            </div>
            <p className="mt-2 text-xs text-gray-600">
              Tablo, seçilen tarihler arasında yapılan başvurularla oluşturulur (iki gün de dahil).
              {filtreVar ? " Yukarıda seçili ilçe / oturum / sınıf filtreleri de uygulanır." : ""} Dosyada okul × sınıf tablosu ile sınıf, ilçe ve
              günlük özet sayfaları bulunur.
            </p>
            {excelHata ? <p className="mt-1 text-xs text-red-600">{excelHata}</p> : null}
          </div>
        ) : null}

        {/* Filtreler: tek satır */}
        <div className="flex flex-wrap items-center gap-2 border-b bg-white px-4 py-2.5 sm:px-6">
          <select value={ilce} onChange={(e) => setIlce(e.target.value)} aria-label="İlçe" className="h-9 w-auto min-w-[150px] max-w-full rounded-lg border border-gray-300 bg-white py-0 pl-3 pr-9 text-sm leading-9">
            <option value="">Tüm ilçeler</option>
            {ilceler.map((i) => <option key={i} value={i}>{i}</option>)}
          </select>
          {aktifDonem ? (
            <select value={oturum} onChange={(e) => setOturum(e.target.value)} aria-label="Sınav oturumu" className="h-9 w-auto min-w-[150px] max-w-full rounded-lg border border-gray-300 bg-white py-0 pl-3 pr-9 text-sm leading-9">
              <option value="">Tüm oturumlar</option>
              {AKTIF_OTURUMLAR.map((o) => <option key={o.key} value={o.key}>{sinavOturumuEtiketi(o.gun, o.oturum)}</option>)}
            </select>
          ) : null}
          <select value={sinif} onChange={(e) => setSinif(e.target.value)} aria-label="Sınıf" className="h-9 w-auto min-w-[150px] max-w-full rounded-lg border border-gray-300 bg-white py-0 pl-3 pr-9 text-sm leading-9">
            <option value="">Tüm sınıflar</option>
            {SINIFLAR.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          {filtreVar ? (
            <button type="button" onClick={() => { setIlce(""); setOturum(""); setSinif("") }} className="h-9 rounded-lg px-3 text-sm text-blue-700 hover:bg-blue-50">
              Filtreleri temizle
            </button>
          ) : null}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          {/* 0) Sütun grafik: okul × sınıf düzeyi */}
          {secili.length > 0 ? <SinifOkulSutunGrafigi okullar={okullar} siniflar={sutunlar} goster={goster} gizle={gizle} /> : null}

          {/* Özet */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { etiket: "Başvuru", deger: secili.length.toLocaleString("tr-TR") },
              { etiket: "Okul", deger: okullar.length.toLocaleString("tr-TR") },
              { etiket: "İlçe", deger: ilceDagilimi.length.toLocaleString("tr-TR") },
              { etiket: "En çok başvuru", deger: enCokOkul ? String(enCokOkul.toplam) : "-", alt: enCokOkul?.ad },
            ].map((k) => (
              <div key={k.etiket} className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs font-medium text-gray-500">{k.etiket}</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{k.deger}</p>
                {k.alt ? <p className="mt-0.5 truncate text-xs text-gray-500" title={k.alt}>{k.alt}</p> : null}
              </div>
            ))}
          </div>

          {secili.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">Seçilen filtrelere uygun başvuru yok.</div>
          ) : (
            <>
              {/* 1) Isı haritası: okul × sınıf */}
              <section className="rounded-xl border border-gray-200 bg-white p-4">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-gray-900">Okullara göre sınıf bazında başvurular</h3>
                    <p className="text-xs text-gray-500">Yatay eksen sınıf, dikey eksen okul. Renk koyulaştıkça başvuru sayısı artar.</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-500" aria-hidden>
                    <span>Az</span>
                    {RAMPA.map((c) => <span key={c} className="h-3 w-5 rounded-sm" style={{ background: c }} />)}
                    <span>Çok</span>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-separate text-sm" style={{ borderSpacing: 2 }}>
                    <thead>
                      <tr>
                        <th className="sticky left-0 z-10 min-w-[130px] bg-white px-2 py-1.5 text-left sm:min-w-[180px] text-xs font-medium text-gray-500">Okul</th>
                        {sutunlar.map((s) => <th key={s} className="min-w-[44px] px-1 py-1.5 text-center text-xs font-medium text-gray-500">{s.replace(". Sınıf", ".")}</th>)}
                        <th className="min-w-[56px] px-1 py-1.5 text-center text-xs font-semibold text-gray-700">Toplam</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gorunenOkullar.map((o) => (
                        <tr key={o.okul}>
                          <th scope="row" className="sticky left-0 z-10 max-w-[130px] bg-white px-2 py-1 text-left sm:max-w-[280px] align-middle font-normal">
                            <span className="block truncate text-gray-900" title={o.okul}>{o.ad}</span>
                            <span className="block text-[11px] text-gray-500">{o.ilce}</span>
                          </th>
                          {sutunlar.map((s) => {
                            const n = o.sinif[s] ?? 0
                            const { bg, fg } = rampaRengi(n, enBuyukHucre)
                            return (
                              <td
                                key={s}
                                tabIndex={n ? 0 : -1}
                                onMouseEnter={(e) => goster(e, o.ad, [`${s}: ${n} başvuru`, `Okul toplamı: ${o.toplam}`])}
                                onFocus={(e) => goster(e, o.ad, [`${s}: ${n} başvuru`, `Okul toplamı: ${o.toplam}`])}
                                onMouseLeave={gizle}
                                onBlur={gizle}
                                className={`h-9 rounded text-center text-sm tabular-nums ${n ? "font-semibold" : "bg-gray-50"}`}
                                style={n ? { background: bg, color: fg } : undefined}
                              >
                                {n || ""}
                              </td>
                            )
                          })}
                          <td className="text-center font-semibold tabular-nums text-gray-900">{o.toplam}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row" className="sticky left-0 z-10 bg-white px-2 py-1.5 text-left text-xs font-semibold text-gray-700">
                          Toplam {tumOkullar || okullar.length <= 20 ? "" : "(tüm okullar)"}
                        </th>
                        {sutunlar.map((s) => <td key={s} className="py-1.5 text-center text-xs font-semibold tabular-nums text-gray-700">{sinifToplam(s)}</td>)}
                        <td className="py-1.5 text-center text-xs font-bold tabular-nums text-gray-900">{secili.length}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                {okullar.length > 20 ? (
                  <button type="button" onClick={() => setTumOkullar((v) => !v)} className="mt-2 rounded-lg px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50">
                    {tumOkullar ? "İlk 20 okulu göster" : `Tüm okulları göster (${okullar.length})`}
                  </button>
                ) : null}
              </section>

              {/* 2) Okul bazında toplam, kademe kırılımlı */}
              <section className="rounded-xl border border-gray-200 bg-white p-4">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-gray-900">Okul bazında başvuru sayısı</h3>
                    <p className="text-xs text-gray-500">Çubuk uzunluğu başvuru sayısı; renkler kademe.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
                    {KADEMELER.map((k) => (
                      <span key={k.ad} className="inline-flex items-center gap-1.5">
                        <span className="h-3 w-3 rounded-sm" style={{ background: k.renk }} />
                        {k.ad}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {gorunenOkullar.map((o) => (
                    <div key={o.okul} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-3 sm:grid-cols-[260px_minmax(0,1fr)]">
                      <span className="truncate text-sm text-gray-800" title={o.okul}>{o.ad}</span>
                      <div className="flex items-center gap-2">
                        <div className="flex h-5 gap-[2px]" style={{ width: `${(o.toplam / enBuyukOkul) * 100}%`, minWidth: 4 }}>
                          {KADEMELER.map((k, i) => {
                            const n = k.siniflar.reduce((t, s) => t + (o.sinif[s] ?? 0), 0)
                            if (!n) return null
                            const sonDolu = !KADEMELER.slice(i + 1).some((kk) => kk.siniflar.some((s) => o.sinif[s]))
                            return (
                              <div
                                key={k.ad}
                                tabIndex={0}
                                onMouseEnter={(e) => goster(e, o.ad, [`${k.ad}: ${n} başvuru`, ...k.siniflar.filter((s) => o.sinif[s]).map((s) => `${s}: ${o.sinif[s]}`)])}
                                onFocus={(e) => goster(e, o.ad, [`${k.ad}: ${n} başvuru`])}
                                onMouseLeave={gizle}
                                onBlur={gizle}
                                className={`h-full ${sonDolu ? "rounded-r" : ""}`}
                                style={{ flexGrow: n, flexBasis: 0, background: k.renk, minWidth: 3 }}
                              />
                            )
                          })}
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-gray-700">{o.toplam}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <div className="grid gap-4 lg:grid-cols-2">
                {/* 3) İlçe dağılımı */}
                <section className="rounded-xl border border-gray-200 bg-white p-4">
                  <h3 className="text-base font-semibold text-gray-900">İlçelere göre başvurular</h3>
                  <p className="mb-3 text-xs text-gray-500">Okulun bulunduğu ilçe.</p>
                  <div className="space-y-1.5">
                    {ilceDagilimi.map(([ad, n]) => (
                      <div key={ad} className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3">
                        <span className="truncate text-sm text-gray-800">{ad}</span>
                        <div className="flex items-center gap-2">
                          <div
                            className="h-4 rounded-r"
                            style={{ width: `${(n / ilceDagilimi[0][1]) * 100}%`, minWidth: 3, background: MAVI }}
                            onMouseEnter={(e) => goster(e, ad, [`${n} başvuru`, `%${Math.round((n / secili.length) * 100)}`])}
                            onMouseLeave={gizle}
                          />
                          <span className="text-xs font-semibold tabular-nums text-gray-700">{n}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* 4) Günlük başvuru */}
                <section className="rounded-xl border border-gray-200 bg-white p-4">
                  <h3 className="text-base font-semibold text-gray-900">Günlük başvuru sayısı</h3>
                  <p className="mb-3 text-xs text-gray-500">
                    {gunluk.length ? `${gunEtiketi(gunluk[0][0])} – ${gunEtiketi(gunluk[gunluk.length - 1][0])}` : ""}
                  </p>
                  <div className="flex h-44 items-end gap-[2px] border-b border-gray-300">
                    {gunluk.map(([gun, n]) => (
                      <div
                        key={gun}
                        className="flex h-full flex-1 items-end"
                        onMouseEnter={(e) => goster(e, gunEtiketi(gun), [`${n} başvuru`])}
                        onMouseLeave={gizle}
                      >
                        <div className="w-full rounded-t" style={{ height: `${(n / enBuyukGun) * 100}%`, minHeight: n ? 3 : 0, background: MAVI }} />
                      </div>
                    ))}
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] text-gray-500">
                    <span>{gunluk.length ? gunEtiketi(gunluk[0][0]) : ""}</span>
                    <span>En yüksek gün: {enBuyukGun}</span>
                    <span>{gunluk.length ? gunEtiketi(gunluk[gunluk.length - 1][0]) : ""}</span>
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      </div>

      {ipucu ? (
        <div
          role="tooltip"
          className={`pointer-events-none fixed z-[90] max-w-[260px] -translate-x-1/2 rounded-lg bg-gray-900 px-3 py-2 text-xs text-white shadow-lg ${
            ipucu.y > 40 + 18 * (ipucu.satirlar.length + 1) ? "-translate-y-full" : ""
          }`}
          style={{
            left: Math.min(Math.max(ipucu.x, 140), window.innerWidth - 140),
            top:
              ipucu.y > 40 + 18 * (ipucu.satirlar.length + 1)
                ? ipucu.y - 6
                : Math.min(ipucu.alt + 6, window.innerHeight - 40 - 18 * (ipucu.satirlar.length + 1)),
          }}
        >
          <p className="font-semibold">{ipucu.baslik}</p>
          {ipucu.satirlar.map((s) => <p key={s} className="text-gray-200">{s}</p>)}
        </div>
      ) : null}
    </div>
  )
}
