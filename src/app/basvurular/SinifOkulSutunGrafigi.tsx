"use client"

import { useMemo, useState } from "react"
import { X } from "lucide-react"

export type GrafikOkul = { okul: string; ilce: string; ad: string; toplam: number; sinif: Record<string, number> }

/** Sınıf renkleri: kademe tonu (ilkokul mavi, ortaokul turuncu, lise yeşil), sınıf yükseldikçe koyulaşır */
export const SINIF_RENK: Record<string, string> = {
  "3. Sınıf": "#8fc1f5",
  "4. Sınıf": "#257de0",
  "5. Sınıf": "#fbb98a",
  "6. Sınıf": "#f7924f",
  "7. Sınıf": "#e06a1f",
  "8. Sınıf": "#a84a10",
  "9. Sınıf": "#7fdcc4",
  "10. Sınıf": "#00b894",
  "11. Sınıf": "#00745d",
}

const KADEME_GRUPLARI = [
  { ad: "İlkokul", siniflar: ["3. Sınıf", "4. Sınıf"] },
  { ad: "Ortaokul", siniflar: ["5. Sınıf", "6. Sınıf", "7. Sınıf", "8. Sınıf"] },
  { ad: "Lise", siniflar: ["9. Sınıf", "10. Sınıf", "11. Sınıf"] },
]

const YUKSEKLIK = 320

function guzelAdim(x: number) {
  if (x <= 1) return 1
  const p = Math.pow(10, Math.floor(Math.log10(x)))
  const f = x / p
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p
}

type Siralama = "sayi" | "ad" | "ilce"
type Gorunum = "yigilmis" | "yanyana"

export function SinifOkulSutunGrafigi({
  okullar,
  siniflar,
  goster,
  gizle,
}: {
  okullar: GrafikOkul[]
  siniflar: string[]
  goster: (e: React.MouseEvent | React.FocusEvent, baslik: string, satirlar: string[]) => void
  gizle: () => void
}) {
  const [gorunum, setGorunum] = useState<Gorunum>("yigilmis")
  const [siralama, setSiralama] = useState<Siralama>("sayi")
  const [gizli, setGizli] = useState<string[]>([])
  const [secilen, setSecilen] = useState<string | null>(null)

  const seriler = siniflar.filter((s) => !gizli.includes(s))
  const gorunurToplam = (o: GrafikOkul) => seriler.reduce((t, s) => t + (o.sinif[s] ?? 0), 0)

  const sirali = useMemo(() => {
    const liste = okullar.filter((o) => seriler.some((s) => o.sinif[s]))
    const say = (o: GrafikOkul) => seriler.reduce((t, s) => t + (o.sinif[s] ?? 0), 0)
    return liste.sort((a, b) => {
      if (siralama === "ad") return a.ad.localeCompare(b.ad, "tr")
      if (siralama === "ilce") return a.ilce.localeCompare(b.ilce, "tr") || say(b) - say(a)
      return say(b) - say(a) || a.ad.localeCompare(b.ad, "tr")
    })
    // seriler her render'da yeniden oluşur; içerik değişimi gizli/siniflar ile izlenir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [okullar, siralama, gizli, siniflar])

  const yanyana = gorunum === "yanyana" && seriler.length > 1
  const enBuyuk = Math.max(
    1,
    ...sirali.map((o) => (yanyana ? Math.max(...seriler.map((s) => o.sinif[s] ?? 0)) : gorunurToplam(o)))
  )
  const adim = guzelAdim(enBuyuk / 5)
  const tepe = Math.ceil(enBuyuk / adim) * adim
  const isaretler: number[] = []
  for (let v = 0; v <= tepe; v += adim) isaretler.push(v)

  const cubukGen = yanyana ? (seriler.length > 6 ? 7 : 10) : 34
  const yuvaGen = yanyana ? seriler.length * (cubukGen + 1) + 14 : 48
  const genelToplam = sirali.reduce((t, o) => t + gorunurToplam(o), 0)

  const satirlar = (o: GrafikOkul) => {
    const t = gorunurToplam(o)
    return [
      `${o.ilce} · toplam ${t} başvuru`,
      ...seriler.filter((s) => o.sinif[s]).map((s) => `${s}: ${o.sinif[s]} (%${Math.round(((o.sinif[s] ?? 0) / t) * 100)})`),
    ]
  }

  const seciliOkul = secilen ? okullar.find((o) => o.okul === secilen) : undefined

  const degistirSeri = (s: string) =>
    setGizli((g) => (g.includes(s) ? g.filter((x) => x !== s) : g.length + 1 >= siniflar.length ? g : [...g, s]))

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-gray-900">Sınıf düzeyi ve okula göre başvurular</h3>
          <p className="text-xs text-gray-500">
            Her sütun bir okul; renkler sınıf düzeyi. Ayrıntı için sütunun üzerine gelin, sabitlemek için tıklayın.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-gray-300 p-0.5 text-xs" role="group" aria-label="Grafik görünümü">
            {(
              [
                ["yigilmis", "Yığılmış"],
                ["yanyana", "Yan yana"],
              ] as const
            ).map(([k, etiket]) => (
              <button
                key={k}
                type="button"
                aria-pressed={gorunum === k}
                onClick={() => setGorunum(k)}
                className={`rounded-md px-2.5 py-1.5 font-medium ${gorunum === k ? "bg-indigo-600 text-white" : "text-gray-700 hover:bg-gray-100"}`}
              >
                {etiket}
              </button>
            ))}
          </div>
          <select
            value={siralama}
            onChange={(e) => setSiralama(e.target.value as Siralama)}
            aria-label="Sıralama"
            className="h-8 w-auto min-w-[150px] rounded-lg border border-gray-300 bg-white py-0 pl-3 pr-9 text-xs leading-8"
          >
            <option value="sayi">Başvuru sayısına göre</option>
            <option value="ad">Okul adına göre</option>
            <option value="ilce">İlçeye göre</option>
          </select>
        </div>
      </div>

      {/* Lejant: tıklayınca sınıf gizlenir / gösterilir */}
      {siniflar.length > 1 ? (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          {KADEME_GRUPLARI.map((k) => {
            const ks = k.siniflar.filter((s) => siniflar.includes(s))
            if (!ks.length) return null
            return (
              <div key={k.ad} className="flex flex-wrap items-center gap-1">
                <span className="mr-0.5 font-medium text-gray-500">{k.ad}:</span>
                {ks.map((s) => {
                  const kapali = gizli.includes(s)
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={!kapali}
                      onClick={() => degistirSeri(s)}
                      title={kapali ? `${s} göster` : `${s} gizle`}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 ${kapali ? "border-dashed border-gray-300 text-gray-400" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}
                    >
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: kapali ? "#e5e7eb" : SINIF_RENK[s] }} />
                      {s.replace(". Sınıf", ".")}
                    </button>
                  )
                })}
              </div>
            )
          })}
          {gizli.length ? (
            <button type="button" onClick={() => setGizli([])} className="rounded-md px-1.5 py-0.5 text-blue-700 hover:bg-blue-50">
              Tümünü göster
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex">
        {/* Y ekseni */}
        <div className="relative w-9 shrink-0" style={{ height: YUKSEKLIK }} aria-hidden>
          {isaretler.map((v) => (
            <span
              key={v}
              className="absolute right-1.5 text-[11px] tabular-nums text-gray-500"
              style={{ bottom: `${(v / tepe) * 100}%`, transform: "translateY(50%)" }}
            >
              {v}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1 overflow-x-auto pb-1">
          <div style={{ width: Math.max(sirali.length * yuvaGen, 200) }}>
            {/* Çizim alanı */}
            <div className="relative border-b border-gray-300" style={{ height: YUKSEKLIK }}>
              {isaretler.slice(1).map((v) => (
                <div key={v} className="absolute inset-x-0 border-t border-gray-100" style={{ bottom: `${(v / tepe) * 100}%` }} />
              ))}
              <div className="absolute inset-0 flex items-end">
                {sirali.map((o) => {
                  const t = gorunurToplam(o)
                  const aktif = secilen === o.okul
                  return (
                    <button
                      key={o.okul}
                      type="button"
                      onMouseEnter={(e) => goster(e, o.ad, satirlar(o))}
                      onFocus={(e) => goster(e, o.ad, satirlar(o))}
                      onMouseLeave={gizle}
                      onBlur={gizle}
                      onClick={() => setSecilen(aktif ? null : o.okul)}
                      aria-label={`${o.ad}: ${t} başvuru`}
                      className={`relative flex h-full shrink-0 flex-col items-center justify-end ${aktif ? "bg-indigo-50" : "hover:bg-gray-50"}`}
                      style={{ width: yuvaGen }}
                    >
                      {yanyana ? (
                        <>
                          <span className="mb-0.5 text-[10px] font-semibold tabular-nums text-gray-700">{t}</span>
                          <div className="flex items-end gap-px">
                            {seriler.map((s) => {
                              const n = o.sinif[s] ?? 0
                              return (
                                <div
                                  key={s}
                                  className="rounded-t-[2px]"
                                  style={{
                                    width: cubukGen,
                                    height: n ? Math.max(2, (n / tepe) * (YUKSEKLIK - 18)) : 0,
                                    background: SINIF_RENK[s],
                                  }}
                                />
                              )
                            })}
                          </div>
                        </>
                      ) : (
                        <>
                          <span className="mb-0.5 text-[11px] font-semibold tabular-nums text-gray-700">{t}</span>
                          <div className="flex flex-col-reverse gap-[2px]" style={{ width: cubukGen }}>
                            {seriler.map((s, i) => {
                              const n = o.sinif[s] ?? 0
                              if (!n) return null
                              const enUst = !seriler.slice(i + 1).some((x) => o.sinif[x])
                              return (
                                <div
                                  key={s}
                                  className={enUst ? "rounded-t" : ""}
                                  style={{ height: Math.max(3, (n / tepe) * (YUKSEKLIK - 18)), background: SINIF_RENK[s] }}
                                />
                              )
                            })}
                          </div>
                        </>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
            {/* X ekseni: okul adları */}
            <div className="flex" aria-hidden>
              {sirali.map((o) => (
                <div key={o.okul} className="flex shrink-0 justify-center pt-1.5" style={{ width: yuvaGen }}>
                  <span
                    className={`truncate text-[11px] ${secilen === o.okul ? "font-semibold text-indigo-700" : "text-gray-600"}`}
                    style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", maxHeight: 140 }}
                    title={o.okul}
                  >
                    {o.ad}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-gray-500">
        {sirali.length} okul · {genelToplam} başvuru{gizli.length ? ` · gizlenen: ${gizli.map((s) => s.replace(". Sınıf", ".")).join(", ")} sınıf` : ""}
        {sirali.length * yuvaGen > 900 ? " · tüm okullar için grafiği yatay kaydırın" : ""}
      </p>

      {seciliOkul ? <OkulDetayi okul={seciliOkul} siniflar={siniflar} onKapat={() => setSecilen(null)} /> : null}
    </section>
  )
}

function OkulDetayi({ okul, siniflar, onKapat }: { okul: GrafikOkul; siniflar: string[]; onKapat: () => void }) {
  const enBuyuk = Math.max(1, ...siniflar.map((s) => okul.sinif[s] ?? 0))
  return (
    <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-gray-900">{okul.ad}</p>
          <p className="text-xs text-gray-500">
            {okul.ilce} · toplam {okul.toplam} başvuru
          </p>
        </div>
        <button type="button" onClick={onKapat} aria-label="Okul ayrıntısını kapat" className="rounded-md p-1 text-gray-500 hover:bg-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        {siniflar.map((s) => {
          const n = okul.sinif[s] ?? 0
          return (
            <div key={s} className="grid grid-cols-[64px_minmax(0,1fr)_64px] items-center gap-2 text-xs">
              <span className="text-gray-700">{s}</span>
              <div className="h-3 rounded-sm bg-white">
                {n ? <div className="h-full rounded-r-sm" style={{ width: `${(n / enBuyuk) * 100}%`, background: SINIF_RENK[s] }} /> : null}
              </div>
              <span className="text-right tabular-nums text-gray-700">
                {n ? `${n} · %${Math.round((n / okul.toplam) * 100)}` : "–"}
              </span>
            </div>
          )
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        {KADEME_GRUPLARI.map((k) => {
          const n = k.siniflar.reduce((t, s) => t + (okul.sinif[s] ?? 0), 0)
          return n ? (
            <span key={k.ad} className="rounded-full bg-white px-2 py-0.5 text-gray-700">
              {k.ad}: <b className="tabular-nums">{n}</b>
            </span>
          ) : null
        })}
      </div>
    </div>
  )
}
