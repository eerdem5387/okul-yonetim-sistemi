"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, ArrowLeft, DoorOpen, FileDown, Loader2, Lock, LockOpen, Send, Shuffle, UserPlus, Users, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { AKTIF_OTURUMLAR } from "@/lib/bursluluk"
import { hataMesaji, istek, IstekHatasi, secimSinifi } from "@/lib/derslik/istemci"
import type { ListeTuru } from "@/lib/derslik/pdf"
import type { BurslulukDerslikVerisi, SinavSalonuDto } from "@/lib/derslik/tipler"
import { notify } from "@/lib/notify"
import { GozetmenPenceresi } from "./GozetmenPenceresi"

const URL_KOK = "/api/bursluluk-derslik"
const LISTE_ADI: Record<ListeTuru, string> = { kapi: "Kapı listesi", yoklama: "Yoklama listesi", genel: "Genel liste" }

/** "4. sınıf 18, 5. sınıf 2" */
function duzeyOzeti(ogrenciler: { sinif: string }[]) {
  const say = new Map<string, number>()
  for (const o of ogrenciler) say.set(o.sinif, (say.get(o.sinif) ?? 0) + 1)
  return [...say].sort((a, b) => Number(a[0]) - Number(b[0])).map(([s, n]) => `${s ? `${s}. sınıf` : "Sınıfı belirsiz"}: ${n}`)
}

function Sayi({ ad, deger, uyari }: { ad: string; deger: string | number; uyari?: boolean }) {
  return (
    <div className="rounded-lg border bg-white px-4 py-3">
      <p className="text-xs text-slate-600">{ad}</p>
      <p className={`text-xl font-semibold tabular-nums ${uyari ? "text-amber-700" : "text-slate-800"}`}>{deger}</p>
    </div>
  )
}

export default function BurslulukDerslikView() {
  const [oturum, setOturum] = useState<string>(AKTIF_OTURUMLAR[0].key)
  const [veri, setVeri] = useState<BurslulukDerslikVerisi | null>(null)
  const [hata, setHata] = useState("")
  const [mesgul, setMesgul] = useState(false)
  /** derslikId → kontenjan (metin); yalnızca seçili derslikler */
  const [secim, setSecim] = useState<Record<string, string>>({})
  const [acik, setAcik] = useState<string | null>(null)
  const [gozetmenSalonu, setGozetmenSalonu] = useState<string | null>(null)
  const sonIstek = useRef(0)

  const yukle = useCallback(async () => {
    const no = ++sonIstek.current
    try {
      const v = await istek<BurslulukDerslikVerisi>(`${URL_KOK}?oturum=${oturum}`)
      if (no !== sonIstek.current) return
      setVeri(v)
      setSecim(Object.fromEntries(v.salonlar.map((s) => [s.derslikId, String(s.kontenjan)])))
      setHata("")
    } catch (e) {
      if (no === sonIstek.current) setHata(hataMesaji(e))
    }
  }, [oturum])

  useEffect(() => {
    setVeri(null)
    setAcik(null)
    void yukle()
  }, [yukle])

  const calistir = async (is: () => Promise<string | null>) => {
    setMesgul(true)
    try {
      const m = await is()
      if (m) notify(m, "success")
    } catch (e) {
      notify(hataMesaji(e), "error")
    }
    await yukle()
    setMesgul(false)
  }

  const salonlar = useMemo(() => veri?.salonlar ?? [], [veri])
  const kayitli = useMemo(() => Object.fromEntries(salonlar.map((s) => [s.derslikId, String(s.kontenjan)])), [salonlar])
  const degisti = Object.keys(secim).length !== salonlar.length || Object.entries(secim).some(([k, v]) => kayitli[k] !== v)
  const basvuru = veri?.oturumlar.find((o) => o.key === oturum)
  const kapasite = Object.values(secim).reduce((t, v) => t + (Number(v) || 0), 0)
  const yerlesen = salonlar.reduce((t, s) => t + s.ogrenciler.length, 0)
  const taslak = salonlar.reduce((t, s) => t + s.gozetmenler.filter((g) => !g.yayinda).length, 0)
  const gozetmensiz = salonlar.filter((s) => s.ogrenciler.length && !s.gozetmenler.length).length
  const secilebilir = (veri?.derslikler ?? []).filter((d) => d.aktif || secim[d.id] !== undefined)

  const gruplar = [...(veri?.bloklar ?? []), { id: "", ad: "Bloğu seçilmemiş" }]
    .map((b) => ({ ...b, derslikler: secilebilir.filter((d) => (d.blokId ?? "") === b.id) }))
    .filter((g) => g.derslikler.length)

  /** Bloktaki tüm derslikleri seçer; hepsi seçiliyse çıkarır */
  const blokSec = (derslikler: { id: string; sinavKontenjan: number }[]) => {
    const y = { ...secim }
    const hepsi = derslikler.every((d) => y[d.id] !== undefined)
    for (const d of derslikler) {
      if (hepsi) delete y[d.id]
      else y[d.id] ??= String(d.sinavKontenjan)
    }
    setSecim(y)
  }

  /** Seçili derslikleri kaydeder; kullanıcı onay vermezse false */
  const salonKaydet = async (): Promise<boolean> => {
    const govde = { oturum, salonlar: Object.entries(secim).map(([derslikId, k]) => ({ derslikId, kontenjan: Number(k) })) }
    try {
      await istek(URL_KOK, "PUT", govde)
    } catch (e) {
      if (!(e instanceof IstekHatasi) || !e.govde?.onayGerekli) throw e
      if (!window.confirm(`${e.message} Devam edilsin mi?`)) return false
      await istek(URL_KOK, "PUT", { ...govde, onay: true })
    }
    return true
  }

  const otomatik = (mod: "tamamla" | "bastan") => {
    if (mod === "bastan" && !window.confirm("Elle sabitlenenler dışındaki tüm öğrencilerin dersliği ve sıra numarası değişebilir. Baştan dağıtılsın mı?")) return
    void calistir(async () => {
      if (degisti && !(await salonKaydet())) return null
      const r = await istek<{ yerlesen: number; acikta: number }>(`${URL_KOK}/ata`, "POST", { oturum, mod })
      if (r.acikta) {
        notify(`${r.yerlesen} öğrenci yerleşti, ${r.acikta} öğrenciye yer kalmadı. Derslik ekleyin ya da kontenjanı artırın.`, "warning")
        return null
      }
      return r.yerlesen ? `${r.yerlesen} öğrenci dersliklere yerleştirildi` : "Yerleşecek öğrenci yok"
    })
  }

  const ogrenci = (govde: { basvuruId: string; salonId?: string | null; sabit?: boolean }) =>
    void calistir(async () => {
      await istek(`${URL_KOK}/ogrenci`, "PUT", govde)
      return null
    })

  const yayinla = () => {
    if (!window.confirm(`${taslak} görev öğretmenlerin Sorumluluklarım ekranına düşecek ve bildirim gidecek. Yayınlansın mı?`)) return
    void calistir(async () => {
      const r = await istek<{ yayinlanan: number }>(`${URL_KOK}/yayinla`, "POST", { oturum })
      return `${r.yayinlanan} gözetmen görevi yayınlandı`
    })
  }

  const pdf = async (tur: ListeTuru, liste: SinavSalonuDto[]) => {
    try {
      const { derslikListesiPdf } = await import("@/lib/derslik/pdf")
      const font = await fetch("/fonts/Inter-Medium.ttf")
      if (!font.ok) throw new Error("Yazı tipi yüklenemedi")
      const bytes = await derslikListesiPdf({ tur, salonlar: liste, oturum: basvuru?.etiket ?? "", fontBytes: await font.arrayBuffer() })
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }))
      const a = document.createElement("a")
      a.href = url
      a.download = `bursluluk-${tur}-${oturum}${liste.length === 1 && tur !== "genel" ? `-${liste[0].ad}` : ""}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      notify(hataMesaji(e), "error")
    }
  }

  const salonSecenekleri = (haric?: string) =>
    salonlar
      .filter((s) => s.id !== haric)
      .map((s) => (
        <option key={s.id} value={s.id} disabled={s.ogrenciler.length >= s.kontenjan}>
          {s.ad} ({s.ogrenciler.length}/{s.kontenjan})
        </option>
      ))

  const acikSalon = salonlar.find((s) => s.id === acik)
  const seciliSalon = salonlar.find((s) => s.id === gozetmenSalonu)

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 p-3 sm:p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800">
              <DoorOpen className="h-6 w-6 text-teal-600" /> Derslik ve Gözetmen
            </h1>
            <p className="text-sm text-slate-600">Bursluluk sınavı öğrencilerini dersliklere yerleştirin, gözetmenleri görevlendirin.</p>
          </div>
          <Link href="/basvurular" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Başvurular
          </Link>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Sınav oturumu">
          {AKTIF_OTURUMLAR.map((o) => {
            const ozet = veri?.oturumlar.find((x) => x.key === o.key)
            return (
              <Button key={o.key} variant={o.key === oturum ? "default" : "outline"} size="sm" aria-pressed={o.key === oturum} disabled={mesgul} onClick={() => setOturum(o.key)}>
                {o.gun.replace(" - ", " ")} {o.oturum.split(" - ")[1]}
                {ozet ? ` (${ozet.basvuru})` : ""}
              </Button>
            )
          })}
        </div>

        {hata ? (
          <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{hata}</p>
        ) : !veri ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Sayi ad="Başvuru" deger={basvuru?.basvuru ?? 0} />
              <Sayi ad="Yerleşen" deger={yerlesen} />
              <Sayi ad="Derslik bekleyen" deger={veri.atanmamis.length} uyari={veri.atanmamis.length > 0} />
              <Sayi ad="Gözetmensiz derslik" deger={gozetmensiz} uyari={gozetmensiz > 0} />
            </div>

            {veri.oturumsuz.length > 0 && (
              <details className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <summary className="cursor-pointer">
                  <AlertTriangle className="mr-1 inline h-4 w-4" />
                  {veri.oturumsuz.length} başvurunun sınav oturumu belli değil, hiçbir dersliğe yerleşmez. Başvuruyu düzenleyip oturumunu seçin.
                </summary>
                <p className="mt-2">{veri.oturumsuz.map((o) => `${o.adSoyad}${o.sinif ? ` (${o.sinif}. sınıf)` : ""}`).join(", ")}</p>
              </details>
            )}

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Bu oturumda kullanılacak derslikler</CardTitle>
                <CardDescription>
                  Seçilen kontenjan {kapasite}, başvuru {basvuru?.basvuru ?? 0}.{" "}
                  {kapasite < (basvuru?.basvuru ?? 0) && <span className="font-medium text-amber-700">{(basvuru?.basvuru ?? 0) - kapasite} kişilik yer eksik.</span>}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!secilebilir.length ? (
                  <p className="text-sm text-slate-600">
                    Henüz derslik tanımlı değil.{" "}
                    <Link href="/derslikler" className="font-medium text-blue-700 underline">
                      Derslikleri tanımlayın
                    </Link>
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSecim(Object.fromEntries(secilebilir.map((d) => [d.id, secim[d.id] ?? String(d.sinavKontenjan)])))}
                      >
                        Tümünü seç
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setSecim({})}>
                        Seçimi temizle
                      </Button>
                    </div>
                    {gruplar.map((g) => (
                      <div key={g.id} className="space-y-2">
                        {veri.bloklar.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-800">{g.ad}</p>
                            <Button variant="ghost" size="sm" onClick={() => blokSec(g.derslikler)}>
                              {g.derslikler.every((d) => secim[d.id] !== undefined) ? "Bloğu çıkar" : "Bloğu seç"}
                            </Button>
                          </div>
                        )}
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          {g.derslikler.map((d) => {
                            const secili = secim[d.id] !== undefined
                            return (
                              <div key={d.id} className={`flex items-center gap-2 rounded-md border px-3 py-1.5 ${secili ? "border-teal-300 bg-teal-50" : "bg-white"}`}>
                                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                                  <input
                                    type="checkbox"
                                    checked={secili}
                                    onChange={(e) => {
                                      const y = { ...secim }
                                      if (e.target.checked) y[d.id] = String(d.sinavKontenjan)
                                      else delete y[d.id]
                                      setSecim(y)
                                    }}
                                  />
                                  <span className="truncate" title={[d.ad, d.kat].filter(Boolean).join(" · ")}>
                                    {d.ad} {d.kat && <span className="text-xs text-slate-500">{d.kat}</span>}
                                  </span>
                                </label>
                                <div className="w-16 shrink-0">
                                  <Input
                                    type="number"
                                    min={1}
                                    max={1000}
                                    className="h-8 px-2 text-right"
                                    aria-label={`${d.ad} kontenjanı`}
                                    disabled={!secili}
                                    value={secim[d.id] ?? String(d.sinavKontenjan)}
                                    onChange={(e) => setSecim({ ...secim, [d.id]: e.target.value })}
                                  />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" disabled={mesgul || !Object.keys(secim).length || (!veri.atanmamis.length && !degisti)} onClick={() => otomatik("tamamla")}>
                        {mesgul ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Shuffle className="mr-1 h-4 w-4" />} Bekleyenleri otomatik yerleştir
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={mesgul || !degisti}
                        onClick={() => void calistir(async () => ((await salonKaydet()) ? "Derslikler kaydedildi" : null))}
                      >
                        Yalnızca derslikleri kaydet
                      </Button>
                      {yerlesen > 0 && (
                        <Button variant="outline" size="sm" disabled={mesgul} onClick={() => otomatik("bastan")}>
                          Baştan dağıt
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {salonlar.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={mesgul || !taslak} onClick={yayinla}>
                  <Send className="mr-1 h-4 w-4" /> {taslak ? `Gözetmen görevlerini yayınla (${taslak})` : "Yayınlanacak görev yok"}
                </Button>
                {(Object.keys(LISTE_ADI) as ListeTuru[]).map((t) => (
                  <Button key={t} variant="outline" size="sm" disabled={!yerlesen} onClick={() => void pdf(t, salonlar)}>
                    <FileDown className="mr-1 h-4 w-4" /> {LISTE_ADI[t]}
                  </Button>
                ))}
              </div>
            )}

            {veri.atanmamis.length > 0 && salonlar.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Derslik bekleyen öğrenciler ({veri.atanmamis.length})</CardTitle>
                  <CardDescription>Otomatik yerleştirebilir ya da tek tek derslik seçebilirsiniz.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
                    {veri.atanmamis.map((o) => (
                      <li key={o.basvuruId} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                        <span className="min-w-0 flex-1 truncate">
                          {o.adSoyad} <span className="text-xs text-slate-500">{o.sinif ? `${o.sinif}. sınıf · ` : ""}{o.okul}</span>
                        </span>
                        <select
                          className={`${secimSinifi} w-40 shrink-0`}
                          aria-label={`${o.adSoyad} için derslik`}
                          value=""
                          disabled={mesgul}
                          onChange={(e) => ogrenci({ basvuruId: o.basvuruId, salonId: e.target.value })}
                        >
                          <option value="">Derslik seç</option>
                          {salonSecenekleri()}
                        </select>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}

            <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
              {salonlar.map((s) => {
                return (
                  <Card key={s.id}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-800">{s.ad}</p>
                          {s.kat && <p className="text-xs text-slate-500">{s.kat}</p>}
                        </div>
                        <span className="shrink-0 text-sm tabular-nums text-slate-700">
                          {s.ogrenciler.length} / {s.kontenjan}
                        </span>
                      </div>
                      <div className="flex min-h-6 flex-wrap gap-1">
                        {duzeyOzeti(s.ogrenciler).map((d) => (
                          <Badge key={d} variant="outline">{d}</Badge>
                        ))}
                      </div>
                      <div className="flex items-start justify-between gap-2 text-sm">
                        <div className="min-w-0">
                          {s.gozetmenler.length ? (
                            s.gozetmenler.map((g) => (
                              <p key={g.staffId} className="truncate">
                                {g.ad}{" "}
                                <span className={`text-xs ${g.yayinda ? "text-emerald-700" : "text-amber-700"}`}>{g.yayinda ? "yayında" : "taslak"}</span>
                              </p>
                            ))
                          ) : (
                            <p className="text-slate-500">Gözetmen yok</p>
                          )}
                        </div>
                        <Button variant="outline" size="sm" className="shrink-0" onClick={() => setGozetmenSalonu(s.id)}>
                          <UserPlus className="mr-1 h-4 w-4" /> Gözetmen
                        </Button>
                      </div>
                      {s.ogrenciler.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setAcik(s.id)}
                          >
                            <Users className="mr-1 h-4 w-4" /> Öğrenciler
                          </Button>
                          {(["kapi", "yoklama"] as const).map((t) => (
                            <Button key={t} variant="ghost" size="sm" onClick={() => void pdf(t, [s])}>
                              <FileDown className="mr-1 h-4 w-4" /> {t === "kapi" ? "Kapı" : "Yoklama"}
                            </Button>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </>
        )}
      </div>
      {acikSalon && (
        <Dialog open onOpenChange={(a) => !a && setAcik(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {acikSalon.ad} öğrencileri ({acikSalon.ogrenciler.length} / {acikSalon.kontenjan})
              </DialogTitle>
              <DialogDescription>Taşıdığınız öğrenci sabitlenir; &quot;Baştan dağıt&quot; yerini değiştirmez.</DialogDescription>
            </DialogHeader>
            <ul className="max-h-[65vh] divide-y overflow-y-auto rounded-md border">
              {acikSalon.ogrenciler.map((o) => (
                <li key={o.basvuruId} className="flex items-center gap-2 px-2 py-1 text-sm">
                  <span className="w-6 shrink-0 text-right tabular-nums text-slate-500">{o.sira}</span>
                  <span className="min-w-0 flex-1 break-words sm:truncate" title={o.okul}>
                    {o.adSoyad} <span className="text-xs text-slate-500">{o.sinif ? `${o.sinif}. sınıf · ` : ""}{o.okul}</span>
                  </span>
                  <select
                    className={`${secimSinifi} !h-8 w-20 shrink-0 sm:w-28`}
                    aria-label={`${o.adSoyad} öğrencisini taşı`}
                    value=""
                    disabled={mesgul}
                    onChange={(e) => ogrenci({ basvuruId: o.basvuruId, salonId: e.target.value })}
                  >
                    <option value="">Taşı</option>
                    {salonSecenekleri(acikSalon.id)}
                  </select>
                  <button
                    type="button"
                    className="rounded p-1 hover:bg-slate-100"
                    disabled={mesgul}
                    title={o.sabit ? "Sabit: baştan dağıtımda yeri değişmez" : "Yerini sabitle"}
                    aria-label={`${o.adSoyad} yerini ${o.sabit ? "serbest bırak" : "sabitle"}`}
                    onClick={() => ogrenci({ basvuruId: o.basvuruId, sabit: !o.sabit })}
                  >
                    {o.sabit ? <Lock className="h-4 w-4 text-teal-700" /> : <LockOpen className="h-4 w-4 text-slate-400" />}
                  </button>
                  <button
                    type="button"
                    className="rounded p-1 hover:bg-slate-100"
                    disabled={mesgul}
                    title="Derslikten çıkar"
                    aria-label={`${o.adSoyad} öğrencisini derslikten çıkar`}
                    onClick={() => ogrenci({ basvuruId: o.basvuruId, salonId: null })}
                  >
                    <X className="h-4 w-4 text-slate-500" />
                  </button>
                </li>
              ))}
            </ul>
          </DialogContent>
        </Dialog>
      )}
      {seciliSalon && (
        <GozetmenPenceresi
          key={seciliSalon.id}
          salon={seciliSalon}
          salonlar={salonlar}
          oturum={oturum}
          onKapat={() => setGozetmenSalonu(null)}
          onKaydedildi={yukle}
        />
      )}
    </div>
  )
}
