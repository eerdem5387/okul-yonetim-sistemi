"use client"

import Link from "next/link"
import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, FileDown, Plus, Printer, Ruler, Save, Trash2 } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { notify } from "@/lib/notify"
import { AKTIF_BURSLULUK_DONEM, donemEtiketi } from "@/lib/bursluluk"
import { ONERILEN_SINIF_SABLON } from "@/lib/optik-baski/hazir-sablonlar"
import { kapaliAlanKumesi } from "@/lib/optik-baski/isaretler"
import { baskiPlani, derslikPaketleri, planSuz, SINIF_DUZEYLERI, type PlanSayfasi } from "@/lib/optik-baski/plan"
import type { OptikDerslikSalonu } from "@/app/api/bursluluk-derslik/optik/route"
import {
  VARSAYILAN_AYARLAR,
  VARSAYILAN_PROFIL,
  VERI_ETIKETI,
  alanKaydirmaAnahtari,
  type BaskiAyarlari,
  type BaskiBasvurusu,
  type DerslikYeri,
  type OptikSablon,
  type YaziciProfili,
} from "@/lib/optik-baski/tipler"
import { oturumAnahtari, oturumEtiketi, sinifNo } from "@/lib/optik-baski/veri"
import { FormOnizleme } from "./FormOnizleme"

type KayitliAyar = { id: string; ad: string; donem: string; ayarlar: BaskiAyarlari; updatedAt: string }
type Profil = YaziciProfili & { id?: string }

const secimSinifi =
  "h-9 rounded-md border border-input bg-background !py-0 !pl-2 !pr-8 text-sm truncate focus:outline-none focus:ring-2 focus:ring-ring"

async function jsonAl<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || `İstek başarısız (${r.status})`)
  return r.json()
}

async function gonder<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(j?.error || `İstek başarısız (${r.status})`)
  return j as T
}

function pdfIndir(bytes: Uint8Array, ad: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }))
  const a = document.createElement("a")
  a.href = url
  a.download = ad
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const ikili = (url: string) => fetch(url).then((r) => {
  if (!r.ok) throw new Error(`${url} alınamadı`)
  return r.arrayBuffer()
})

export default function OptikBaskiView() {
  const [donem, setDonem] = useState(AKTIF_BURSLULUK_DONEM)
  const [donemler, setDonemler] = useState<{ donem: string; count: number }[]>([])
  const [basvurular, setBasvurular] = useState<BaskiBasvurusu[]>([])
  const [yukleniyor, setYukleniyor] = useState(true)
  const [sablonlar, setSablonlar] = useState<OptikSablon[]>([])
  const [profiller, setProfiller] = useState<Profil[]>([])
  const [profil, setProfil] = useState<Profil>(VARSAYILAN_PROFIL)
  const [kayitlilar, setKayitlilar] = useState<KayitliAyar[]>([])
  const [ayarId, setAyarId] = useState<string>("")
  const [ayarAdi, setAyarAdi] = useState("")
  const [ayar, setAyar] = useState<BaskiAyarlari>({ ...VARSAYILAN_AYARLAR, sinifSablon: ONERILEN_SINIF_SABLON })
  const [arama, setArama] = useState("")
  const [secili, setSecili] = useState<Set<string>>(new Set())
  const [sadeceSecili, setSadeceSecili] = useState(false)
  const [sinifSecimi, setSinifSecimi] = useState("")
  const [onizlemeIdx, setOnizlemeIdx] = useState(0)
  const [alanlariGoster, setAlanlariGoster] = useState(false)
  const [calisiyor, setCalisiyor] = useState<string | null>(null)
  const [hizliSalon, setHizliSalon] = useState({ adet: 10, kapasite: 20 })
  const [derslik, setDerslik] = useState<{ salonlar: OptikDerslikSalonu[]; yerler: Map<string, DerslikYeri> } | null>(null)
  const derslikSirasi = ayar.siralama === "derslik"
  const aktifDonem = donem === AKTIF_BURSLULUK_DONEM

  const derslikYukle = useCallback(async () => {
    const d = await jsonAl<{ salonlar: OptikDerslikSalonu[]; yerler: Record<string, DerslikYeri> }>("/api/bursluluk-derslik/optik")
    setDerslik({ salonlar: d.salonlar, yerler: new Map(Object.entries(d.yerler)) })
  }, [])
  useEffect(() => {
    if (derslikSirasi && aktifDonem) derslikYukle().catch((e) => notify(e.message, "error"))
  }, [derslikSirasi, aktifDonem, derslikYukle])

  const guncelle = (p: Partial<BaskiAyarlari>) => setAyar((a) => ({ ...a, ...p }))

  useEffect(() => {
    jsonAl<{ donemler: { donem: string; count: number }[] }>("/api/basvurular/donemler")
      .then((d) => setDonemler(d.donemler))
      .catch(() => {})
    jsonAl<{ sablonlar: OptikSablon[] }>("/api/optik-baski/sablonlar")
      .then((d) => setSablonlar(d.sablonlar))
      .catch((e) => notify(e.message, "error"))
    jsonAl<{ profiller: Profil[] }>("/api/optik-baski/profiller")
      .then((d) => {
        setProfiller(d.profiller)
        if (d.profiller[0]) setProfil(d.profiller[0])
      })
      .catch(() => {})
  }, [])

  const ayarlariYukle = useCallback(async () => {
    const d = await jsonAl<{ ayarlar: KayitliAyar[] }>(`/api/optik-baski/ayarlar?donem=${encodeURIComponent(donem)}`)
    setKayitlilar(d.ayarlar)
    return d.ayarlar
  }, [donem])

  useEffect(() => {
    setYukleniyor(true)
    setSecili(new Set())
    jsonAl<{ basvurular: BaskiBasvurusu[] }>(`/api/basvurular?limit=10000&donem=${encodeURIComponent(donem)}`)
      .then((d) => setBasvurular(d.basvurular ?? []))
      .catch((e) => notify(e.message, "error"))
      .finally(() => setYukleniyor(false))
    ayarlariYukle().catch(() => {})
  }, [donem, ayarlariYukle])

  // veride görülen oturumlar ve sınıflar
  const oturumlar = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of basvurular) m.set(oturumAnahtari(b), (m.get(oturumAnahtari(b)) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "tr", { numeric: true }))
  }, [basvurular])

  const siniflar = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of basvurular) {
      const s = sinifNo(b.ogrenciSinifi) || "?"
      m.set(s, (m.get(s) ?? 0) + 1)
    }
    return [...m.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))
  }, [basvurular])

  // Numara/salon ataması tüm listeye göre yapılır; sınıf ve işaret seçimi yalnızca süzer
  const tamPlan = useMemo(
    () => baskiPlani(basvurular, ayar, sablonlar, derslikSirasi && aktifDonem ? derslik?.yerler ?? new Map() : undefined),
    [basvurular, ayar, sablonlar, derslikSirasi, aktifDonem, derslik]
  )
  const plan = useMemo(
    () => planSuz(tamPlan, { sinif: sinifSecimi, idler: sadeceSecili ? secili : undefined }),
    [tamPlan, sinifSecimi, sadeceSecili, secili]
  )
  const sinifSayilari = useMemo(() => {
    const m = new Map<string, number>()
    for (const { basvuru } of [...tamPlan.sayfalar, ...tamPlan.basilamayanlar]) {
      const s = sinifNo(basvuru.ogrenciSinifi)
      m.set(s, (m.get(s) ?? 0) + 1)
    }
    return m
  }, [tamPlan])
  const sinifSec = (s: string) => {
    setSinifSecimi(s)
    setOnizlemeIdx(0)
  }

  const kullanilanSablonlar = useMemo(() => {
    const anahtarlar = new Set(Object.values(ayar.sinifSablon).filter(Boolean) as string[])
    return sablonlar.filter((s) => anahtarlar.has(s.anahtar))
  }, [ayar.sinifSablon, sablonlar])

  const listelenen = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase("tr-TR")
    const satirlar = plan.sayfalar.map((s, i) => ({ s, i }))
    if (!q) return satirlar
    return satirlar.filter(({ s }) =>
      `${s.basvuru.ogrenciAdSoyad} ${s.basvuru.ogrenciTc} ${s.basvuru.okul}`.toLocaleLowerCase("tr-TR").includes(q)
    )
  }, [plan.sayfalar, arama])

  const paketler = useMemo(() => (derslikSirasi ? derslikPaketleri(plan) : []), [derslikSirasi, plan])
  const eksikler = useMemo(() => {
    const m = new Map<string, number>()
    if (derslikSirasi)
      for (const { basvuru } of plan.basilamayanlar) {
        const y = derslik?.yerler.get(basvuru.id)
        if (y) m.set(y.salonId, (m.get(y.salonId) ?? 0) + 1)
      }
    return m
  }, [derslikSirasi, plan.basilamayanlar, derslik])
  const gozetmenleri = (salonId: string) => derslik?.salonlar.find((x) => x.id === salonId)?.gozetmenler ?? []

  const uyarili = plan.sayfalar.filter((s) => s.icerik.uyarilar.length).length
  const onizleme = plan.sayfalar[Math.min(onizlemeIdx, plan.sayfalar.length - 1)]
  const formaGore = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of plan.sayfalar) m.set(s.sablon.ad, (m.get(s.sablon.ad) ?? 0) + 1)
    return [...m.entries()]
  }, [plan.sayfalar])

  // ─── ayar kaydet / yükle ───
  function ayarSec(id: string) {
    setAyarId(id)
    const k = kayitlilar.find((x) => x.id === id)
    if (k) {
      setAyarAdi(k.ad)
      setAyar({ ...VARSAYILAN_AYARLAR, ...k.ayarlar })
    } else {
      setAyarAdi("")
      setAyar({ ...VARSAYILAN_AYARLAR, sinifSablon: ONERILEN_SINIF_SABLON })
    }
  }

  async function ayarKaydet(yeni: boolean) {
    if (!ayarAdi.trim()) return notify("Ayara bir ad verin (ör. \"2027 Bursluluk - 9 Ocak\")", "error")
    try {
      if (ayarId && !yeni) {
        await gonder(`/api/optik-baski/ayarlar/${ayarId}`, "PUT", { ad: ayarAdi, ayarlar: ayar })
        await ayarlariYukle()
      } else {
        const r = await gonder<{ ayar: KayitliAyar }>("/api/optik-baski/ayarlar", "POST", { ad: ayarAdi, donem, ayarlar: ayar })
        await ayarlariYukle()
        setAyarId(r.ayar.id)
      }
      notify("Baskı ayarı kaydedildi", "success")
    } catch (e) {
      notify((e as Error).message, "error")
    }
  }

  async function ayarSil() {
    if (!ayarId || !confirm(`"${ayarAdi}" ayarı silinsin mi?`)) return
    await gonder(`/api/optik-baski/ayarlar/${ayarId}`, "DELETE").catch(() => {})
    await ayarlariYukle()
    ayarSec("")
  }

  async function profilKaydet() {
    try {
      const veri = { ad: profil.ad, kaydirmaXMm: profil.kaydirmaXMm, kaydirmaYMm: profil.kaydirmaYMm, olcekX: profil.olcekX, olcekY: profil.olcekY, alanKaydirma: profil.alanKaydirma ?? {} }
      const r = profil.id
        ? await gonder<{ profil: Profil }>(`/api/optik-baski/profiller/${profil.id}`, "PUT", veri)
        : await gonder<{ profil: Profil }>("/api/optik-baski/profiller", "POST", veri)
      setProfil(r.profil)
      const d = await jsonAl<{ profiller: Profil[] }>("/api/optik-baski/profiller")
      setProfiller(d.profiller)
      notify("Yazıcı profili kaydedildi", "success")
    } catch (e) {
      notify((e as Error).message, "error")
    }
  }

  // ─── PDF ───
  async function pdfOlustur(tur: "baski" | "deneme", paket?: { sayfalar: PlanSayfasi[]; ad: string }) {
    const sayfalar = paket ? paket.sayfalar : tur === "deneme" ? plan.sayfalar.slice(0, 5) : plan.sayfalar
    if (!sayfalar.length) return notify("Basılacak öğrenci yok", "error")
    setCalisiyor(paket ? `paket:${paket.ad}` : tur)
    try {
      const { baskiPdfOlustur } = await import("@/lib/optik-baski/pdf")
      const bytes = await baskiPdfOlustur(
        sayfalar.map((s) => ({ sablon: s.sablon, daireler: s.icerik.daireler, yazilar: s.icerik.yazilar })),
        { profil, arkaPlan: tur === "deneme", fontBytes: await ikili("/fonts/Inter-Medium.ttf"), taramaGetir: ikili }
      )
      const ad = [ayarAdi || "optik-baski", sinifSecimi && `${sinifSecimi}-sinif`, paket?.ad].filter(Boolean).join("-").replace(/[^\p{L}\p{N}-]+/gu, "-")
      pdfIndir(bytes, tur === "deneme" ? `${ad}-deneme.pdf` : `${ad}-${sayfalar.length}-sayfa.pdf`)
      if (tur === "baski") {
        gonder("/api/optik-baski/kayitlar", "POST", {
          ayarId: ayarId || null,
          ayarAdi: ayarAdi || "Kaydedilmemiş ayar",
          donem,
          ogrenciSayisi: sayfalar.length,
          ozet: { formlar: sayfalar.reduce<Record<string, number>>((m, x) => ({ ...m, [x.sablon.ad]: (m[x.sablon.ad] ?? 0) + 1 }), {}), profil: profil.ad, sadeceSecili, sinif: sinifSecimi || null, siralama: ayar.siralama, derslik: paket?.ad ?? null },
        }).catch(() => {})
      }
    } catch (e) {
      notify(`PDF oluşturulamadı: ${(e as Error).message}`, "error")
    } finally {
      setCalisiyor(null)
    }
  }

  async function kalibrasyonIndir() {
    setCalisiyor("kalibrasyon")
    try {
      const { kalibrasyonPdfOlustur } = await import("@/lib/optik-baski/pdf")
      pdfIndir(await kalibrasyonPdfOlustur(profil, await ikili("/fonts/Inter-Medium.ttf")), "optik-kalibrasyon.pdf")
    } catch (e) {
      notify((e as Error).message, "error")
    } finally {
      setCalisiyor(null)
    }
  }

  const salonKapasitesi = ayar.salon.salonlar.reduce((t, s) => t + (s.kapasite || 0), 0)

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 p-3 sm:p-4 md:p-6">
      <div className="max-w-[1700px] mx-auto space-y-4">
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
              <Printer className="h-6 w-6 text-blue-600" /> Optik Forma Bilgi Basma
            </h1>
            <p className="text-sm text-slate-600">Başvuru bilgilerini boş optik formların üzerine yazıcıyla basın.</p>
          </div>
          <div className="flex items-center gap-2">
            <select className={secimSinifi} value={donem} onChange={(e) => { setDonem(e.target.value); ayarSec("") }}>
              {(donemler.length ? donemler : [{ donem, count: 0 }]).map((d) => (
                <option key={d.donem} value={d.donem}>
                  {donemEtiketi(d.donem)} dönemi{d.count ? ` (${d.count})` : ""}
                </option>
              ))}
            </select>
            <Link href="/basvurular" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <ArrowLeft className="h-4 w-4 mr-1" /> Başvurular
            </Link>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
          {/* ─── Ayarlar ─── */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Sınav baskı ayarı</CardTitle>
                <CardDescription>Her sınav için ayrı ayar kaydedip sonra tekrar kullanabilirsiniz.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <select className={`${secimSinifi} w-full`} value={ayarId} onChange={(e) => ayarSec(e.target.value)}>
                  <option value="">+ Yeni ayar</option>
                  {kayitlilar.map((k) => (
                    <option key={k.id} value={k.id}>{k.ad}</option>
                  ))}
                </select>
                <Input placeholder="Ayar adı (ör. 2027 Bursluluk - 9 Ocak 1. oturum)" value={ayarAdi} onChange={(e) => setAyarAdi(e.target.value)} />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => ayarKaydet(false)}><Save className="h-4 w-4 mr-1" />{ayarId ? "Kaydet" : "Ayarı kaydet"}</Button>
                  {ayarId && <Button size="sm" variant="outline" onClick={() => ayarKaydet(true)}>Farklı kaydet</Button>}
                  {ayarId && <Button size="sm" variant="outline" className="text-red-600" onClick={ayarSil}><Trash2 className="h-4 w-4" /></Button>}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Oturumlar</CardTitle>
                <CardDescription>Hiçbiri seçilmezse tüm oturumlar basılır.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {oturumlar.map(([k, n]) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={ayar.oturumlar.includes(k)}
                      onChange={(e) => guncelle({ oturumlar: e.target.checked ? [...ayar.oturumlar, k] : ayar.oturumlar.filter((x) => x !== k) })}
                    />
                    <span className="flex-1">{oturumEtiketi(k)}</span>
                    <span className="text-slate-500">{n}</span>
                  </label>
                ))}
                {!oturumlar.length && <p className="text-sm text-slate-500">{yukleniyor ? "Yükleniyor…" : "Bu dönemde başvuru yok."}</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Sınıfa göre optik form</CardTitle>
                <CardDescription>Form seçilmeyen sınıflar basılmaz.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {siniflar.map(([s, n]) => (
                  <div key={s} className="flex items-center gap-2 text-sm">
                    <span className="w-20 shrink-0">{s === "?" ? "Tanınmayan" : `${s}. sınıf`} <span className="text-slate-500">({n})</span></span>
                    <select
                      className={`${secimSinifi} flex-1 min-w-0`}
                      value={ayar.sinifSablon[s] ?? ""}
                      disabled={s === "?"}
                      onChange={(e) => guncelle({ sinifSablon: { ...ayar.sinifSablon, [s]: e.target.value || null } })}
                    >
                      <option value="">— Basılmayacak —</option>
                      {sablonlar.filter((x) => x.aktif).map((x) => (
                        <option key={x.anahtar} value={x.anahtar}>{x.ad}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Numara, kitapçık, salon</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="space-y-1.5">
                  <Label>Sınav numarası</Label>
                  <div className="flex gap-2 items-center">
                    <select className={secimSinifi} value={ayar.sinavNo.tur} onChange={(e) => guncelle({ sinavNo: { ...ayar.sinavNo, tur: e.target.value as "yok" | "sirali" } })}>
                      <option value="yok">Yok</option>
                      <option value="sirali">Sıralı</option>
                    </select>
                    {ayar.sinavNo.tur === "sirali" && (
                      <>
                        <span className="text-slate-500">başlangıç</span>
                        <div className="w-28 shrink-0"><Input type="number" className="px-2" value={ayar.sinavNo.baslangic} onChange={(e) => guncelle({ sinavNo: { ...ayar.sinavNo, baslangic: Number(e.target.value) || 0 } })} /></div>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Kitapçık türü</Label>
                  <div className="flex gap-2 items-center">
                    <select className={secimSinifi} value={ayar.kitapcik.tur} onChange={(e) => guncelle({ kitapcik: { ...ayar.kitapcik, tur: e.target.value as BaskiAyarlari["kitapcik"]["tur"] } })}>
                      <option value="yok">Yok</option>
                      <option value="sabit">Hepsi aynı</option>
                      <option value="donusumlu">Sırayla dönüşümlü</option>
                    </select>
                    {ayar.kitapcik.tur === "sabit" && (
                      <select className={secimSinifi} value={ayar.kitapcik.sabit} onChange={(e) => guncelle({ kitapcik: { ...ayar.kitapcik, sabit: e.target.value } })}>
                        {["A", "B", "C", "D"].map((k) => <option key={k}>{k}</option>)}
                      </select>
                    )}
                    {ayar.kitapcik.tur === "donusumlu" && (
                      <div className="w-24 shrink-0"><Input className="px-2" value={ayar.kitapcik.liste} placeholder="AB" onChange={(e) => guncelle({ kitapcik: { ...ayar.kitapcik, liste: e.target.value.toUpperCase().replace(/[^A-D]/g, "") } })} /></div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Sıralama (oturum içinde)</Label>
                  <select className={`${secimSinifi} w-full`} value={ayar.siralama} onChange={(e) => guncelle({ siralama: e.target.value as BaskiAyarlari["siralama"] })}>
                    <option value="okul">Okul, sonra soyad-ad</option>
                    <option value="ad">Soyad-ad</option>
                    <option value="derslik" disabled={!aktifDonem}>Derslik yerleşimine göre (poşetleme)</option>
                  </select>
                  {derslikSirasi && (
                    <div className="rounded-md bg-blue-50 p-2 text-xs text-slate-700 space-y-1.5">
                      <p>
                        Formlar <Link href="/basvurular/derslikler" className="underline font-medium">Derslik ve Gözetmen</Link> ekranındaki yerleşime göre, derslik derslik ve sıra numarasıyla basılır.
                        Dersliğe yerleşmemiş öğrenci basılmaz. Derslik forma kodlanmaz.
                      </p>
                      {!aktifDonem && <p className="text-red-600">Derslik yerleşimi yalnız güncel dönem için var.</p>}
                      <Button size="sm" variant="outline" className="h-7" onClick={() => derslikYukle().then(() => notify("Derslik yerleşimi güncellendi", "success")).catch((e) => notify(e.message, "error"))}>
                        Yerleşimi yenile
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label>Kurum kodu (formda alan varsa)</Label>
                  <Input value={ayar.kurumKodu} placeholder="ör. 751234" onChange={(e) => guncelle({ kurumKodu: e.target.value.replace(/\D/g, "") })} />
                </div>

                {!derslikSirasi && <div className="space-y-2 border-t pt-3">
                  <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" checked={ayar.salon.aktif} onChange={(e) => guncelle({ salon: { ...ayar.salon, aktif: e.target.checked } })} />
                    Salon / sıra ataması
                  </label>
                  {ayar.salon.aktif && (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-500">Öğrenciler sıralamaya göre salonlara doldurulur; her oturumda baştan başlar. Toplam kapasite: {salonKapasitesi}</p>
                      {ayar.salon.salonlar.map((s, i) => (
                        <div key={i} className="flex gap-2 items-center">
                          <div className="flex-1 min-w-0"><Input value={s.ad} placeholder="Salon adı" onChange={(e) => guncelle({ salon: { ...ayar.salon, salonlar: ayar.salon.salonlar.map((x, j) => (j === i ? { ...x, ad: e.target.value } : x)) } })} /></div>
                          <div className="w-20 shrink-0"><Input type="number" className="px-2" value={s.kapasite} onChange={(e) => guncelle({ salon: { ...ayar.salon, salonlar: ayar.salon.salonlar.map((x, j) => (j === i ? { ...x, kapasite: Number(e.target.value) || 0 } : x)) } })} /></div>
                          <Button size="sm" variant="ghost" onClick={() => guncelle({ salon: { ...ayar.salon, salonlar: ayar.salon.salonlar.filter((_, j) => j !== i) } })}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      ))}
                      <div className="flex flex-wrap gap-2 items-center">
                        <Button size="sm" variant="outline" onClick={() => guncelle({ salon: { ...ayar.salon, salonlar: [...ayar.salon.salonlar, { ad: `Salon ${ayar.salon.salonlar.length + 1}`, kapasite: 20 }] } })}>
                          <Plus className="h-4 w-4 mr-1" /> Salon
                        </Button>
                        <span className="text-xs text-slate-500">veya</span>
                        <div className="w-16 shrink-0"><Input type="number" className="px-2" value={hizliSalon.adet} onChange={(e) => setHizliSalon({ ...hizliSalon, adet: Number(e.target.value) || 0 })} /></div>
                        <span className="text-xs">salon ×</span>
                        <div className="w-16 shrink-0"><Input type="number" className="px-2" value={hizliSalon.kapasite} onChange={(e) => setHizliSalon({ ...hizliSalon, kapasite: Number(e.target.value) || 0 })} /></div>
                        <Button size="sm" variant="outline" onClick={() => guncelle({ salon: { ...ayar.salon, salonlar: Array.from({ length: Math.min(200, hizliSalon.adet) }, (_, i) => ({ ad: `Salon ${i + 1}`, kapasite: hizliSalon.kapasite })) } })}>
                          Oluştur
                        </Button>
                      </div>
                    </div>
                  )}
                </div>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Basılacak alanlar</CardTitle>
                <CardDescription>Kapattığınız alanları öğrenci kendisi doldurur.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {kullanilanSablonlar.map((s) => {
                  const kapali = kapaliAlanKumesi(s, ayar.kapaliAlanlar)
                  return (
                    <div key={s.anahtar} className="space-y-1">
                      <p className="text-sm font-medium">{s.ad}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1">
                        {s.alanlar.map((a) => (
                          <label key={a.id} className="flex items-center gap-2 text-sm" title={`Veri: ${VERI_ETIKETI[a.veri]}`}>
                            <input
                              type="checkbox"
                              checked={!kapali.has(a.id)}
                              onChange={(e) => {
                                const yeni = new Set(kapali)
                                if (e.target.checked) yeni.delete(a.id)
                                else yeni.add(a.id)
                                guncelle({ kapaliAlanlar: { ...ayar.kapaliAlanlar, [s.anahtar]: [...yeni] } })
                              }}
                            />
                            {a.etiket}
                          </label>
                        ))}
                      </div>
                    </div>
                  )
                })}
                {!kullanilanSablonlar.length && <p className="text-sm text-slate-500">Önce sınıflara form seçin.</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Yazıcı ayarı</CardTitle>
                <CardDescription>Kalibrasyon sayfasını basıp ölçtüğünüz kaymayı girin.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <select
                  className={`${secimSinifi} w-full`}
                  value={profil.id ?? ""}
                  onChange={(e) => setProfil(profiller.find((p) => p.id === e.target.value) ?? { ...VARSAYILAN_PROFIL, ad: "Yeni yazıcı" })}
                >
                  <option value="">+ Yeni profil / düzeltmesiz</option>
                  {profiller.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
                </select>
                <Input value={profil.ad} placeholder="Yazıcı adı" onChange={(e) => setProfil({ ...profil, ad: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ["kaydirmaXMm", "Yatay kaydırma (mm, + sağa)", 0.1],
                    ["kaydirmaYMm", "Dikey kaydırma (mm, + aşağı)", 0.1],
                    ["olcekX", "Yatay ölçek", 0.001],
                    ["olcekY", "Dikey ölçek", 0.001],
                  ] as const).map(([k, etiket, adim]) => (
                    <div key={k} className="space-y-1">
                      <Label className="text-xs">{etiket}</Label>
                      <Input type="number" step={adim} value={profil[k]} onChange={(e) => setProfil({ ...profil, [k]: Number(e.target.value) })} />
                    </div>
                  ))}
                </div>
                <details className="rounded-md border border-slate-200 p-2">
                  <summary className="cursor-pointer text-xs font-medium">Tek alanı kaydır (diğer alanlar değişmez)</summary>
                  <p className="mt-1 text-xs text-slate-500">Yalnızca kayan kodlama alanına yazın (mm). Yatay: + sağa, − sola. Dikey: + aşağı, − yukarı.</p>
                  {kullanilanSablonlar.map((s) => (
                    <div key={s.anahtar} className="mt-2 space-y-1">
                      <div className="text-xs font-medium text-slate-700">{s.ad}</div>
                      <div className="grid grid-cols-[1fr_4.5rem_4.5rem] items-center gap-x-2 gap-y-1 text-xs">
                        <span />
                        <span className="text-slate-500">Yatay</span>
                        <span className="text-slate-500">Dikey</span>
                        {s.alanlar.filter((a) => a.tur === "baloncuk").map((a) => (
                          <Fragment key={a.id}>
                            <span>{a.etiket}</span>
                            {(["x", "y"] as const).map((yon) => {
                              const k = alanKaydirmaAnahtari(s.anahtar, a.id, yon)
                              return (
                                <Input
                                  key={yon}
                                  type="number"
                                  step={0.1}
                                  min={-4}
                                  max={4}
                                  aria-label={`${a.etiket} ${yon === "x" ? "yatay" : "dikey"} kaydırma (mm)`}
                                  className="h-8 px-2"
                                  value={profil.alanKaydirma?.[k] ?? 0}
                                  onChange={(e) => setProfil({ ...profil, alanKaydirma: { ...profil.alanKaydirma, [k]: Number(e.target.value) } })}
                                />
                              )
                            })}
                          </Fragment>
                        ))}
                      </div>
                    </div>
                  ))}
                </details>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={profilKaydet}><Save className="h-4 w-4 mr-1" />Profili kaydet</Button>
                  <Button size="sm" variant="outline" onClick={kalibrasyonIndir} disabled={calisiyor === "kalibrasyon"}><Ruler className="h-4 w-4 mr-1" />Kalibrasyon sayfası</Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* ─── Özet, önizleme, liste ─── */}
          <div className="space-y-4 min-w-0">
            <Card>
              <CardContent className="pt-5 space-y-3">
                <div className="flex flex-wrap gap-3 items-center">
                  <div className="text-sm">
                    <span className="text-2xl font-bold text-slate-800">{plan.sayfalar.length}</span> {sinifSecimi ? `öğrenci basılacak (${sinifSecimi}. sınıf)` : "öğrenci basılacak"}
                    {formaGore.length > 0 && <span className="text-slate-500"> · {formaGore.map(([a, n]) => `${a.split(" – ")[0]}: ${n}`).join(" · ")}</span>}
                  </div>
                  <div className="flex-1" />
                  <Button variant="outline" onClick={() => pdfOlustur("deneme")} disabled={!!calisiyor || !plan.sayfalar.length}>
                    <FileDown className="h-4 w-4 mr-1" /> {calisiyor === "deneme" ? "Hazırlanıyor…" : "Düz kağıda deneme (ilk 5)"}
                  </Button>
                  <Button onClick={() => pdfOlustur("baski")} disabled={!!calisiyor || !plan.sayfalar.length} className="bg-blue-600 hover:bg-blue-700">
                    <Printer className="h-4 w-4 mr-1" /> {calisiyor === "baski" ? "Hazırlanıyor…" : `Baskı PDF'i (${plan.sayfalar.length} sayfa)`}
                  </Button>
                </div>
                <div className="rounded-md bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900 flex gap-2">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <div>
                    Yazdırırken ölçeği <b>%100 / Gerçek boyut</b> seçin, <b>&quot;Sayfaya sığdır&quot; kapalı</b> olsun. Optik formları elle besleme tepsisine aynı yönde koyun.
                    İlk kez basmadan önce &quot;Düz kağıda deneme&quot; ile formun taramasıyla birlikte basıp kontrol edin; sonra birkaç gerçek formu okuyucudan geçirin.
                  </div>
                </div>
                {plan.basilamayanlar.length > 0 && (
                  <details className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-900">
                    <summary className="cursor-pointer font-medium">{plan.basilamayanlar.length} öğrenci basılamayacak</summary>
                    <ul className="mt-2 space-y-0.5 max-h-48 overflow-auto">
                      {plan.basilamayanlar.map((b) => (
                        <li key={b.basvuru.id}>
                          {b.basvuru.ogrenciAdSoyad} ({b.basvuru.ogrenciSinifi}) — {b.neden}
                          {derslikSirasi && derslik?.yerler.get(b.basvuru.id) ? ` · ${derslik.yerler.get(b.basvuru.id)!.salonAd}` : ""}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {uyarili > 0 && <p className="text-sm text-amber-700">{uyarili} öğrencide uyarı var (sığmayan isim, formda olmayan harf vb.) — listede sarı işaretli.</p>}
              </CardContent>
            </Card>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-base flex-1">Önizleme</CardTitle>
                    <label className="text-xs flex items-center gap-1 text-slate-600">
                      <input type="checkbox" checked={alanlariGoster} onChange={(e) => setAlanlariGoster(e.target.checked)} /> Şablon alanları
                    </label>
                    <Button size="sm" variant="ghost" disabled={onizlemeIdx <= 0} onClick={() => setOnizlemeIdx((i) => Math.max(0, i - 1))}><ChevronLeft className="h-4 w-4" /></Button>
                    <span className="text-xs text-slate-500 tabular-nums">{plan.sayfalar.length ? Math.min(onizlemeIdx, plan.sayfalar.length - 1) + 1 : 0}/{plan.sayfalar.length}</span>
                    <Button size="sm" variant="ghost" disabled={onizlemeIdx >= plan.sayfalar.length - 1} onClick={() => setOnizlemeIdx((i) => i + 1)}><ChevronRight className="h-4 w-4" /></Button>
                  </div>
                  {onizleme && <CardDescription>{onizleme.basvuru.ogrenciAdSoyad} · {onizleme.sablon.ad}</CardDescription>}
                </CardHeader>
                <CardContent>
                  {onizleme ? (
                    <>
                      <FormOnizleme sablon={onizleme.sablon} icerik={onizleme.icerik} alanlariGoster={alanlariGoster} kapali={kapaliAlanKumesi(onizleme.sablon, ayar.kapaliAlanlar)} />
                      {onizleme.icerik.uyarilar.length > 0 && (
                        <ul className="mt-2 text-xs text-amber-800 list-disc pl-4">
                          {onizleme.icerik.uyarilar.map((u, i) => <li key={i}>{u}</li>)}
                        </ul>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">
                      {sinifSecimi && plan.basilamayanlar.length > 0
                        ? `${sinifSecimi}. sınıftaki ${plan.basilamayanlar.length} öğrenci basılamıyor: ${plan.basilamayanlar[0]!.neden}.`
                        : "Basılacak öğrenci yok."}
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card className="min-w-0">
                <CardHeader className="pb-2 space-y-2">
                  <CardTitle className="text-base">Baskı sırası</CardTitle>
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-600">Sınıf düzeyi</p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sınıf düzeyi">
                      {["", ...SINIF_DUZEYLERI].map((s) => {
                        const adet = s ? sinifSayilari.get(s) ?? 0 : tamPlan.sayfalar.length + tamPlan.basilamayanlar.length
                        const aktif = sinifSecimi === s
                        return (
                          <button
                            key={s || "tumu"}
                            type="button"
                            aria-pressed={aktif}
                            disabled={!adet && !aktif}
                            onClick={() => sinifSec(s)}
                            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                              aktif ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {s ? `${s}. sınıf` : "Tümü"} <span className={`tabular-nums ${aktif ? "text-blue-100" : "text-slate-500"}`}>{adet}</span>
                          </button>
                        )
                      })}
                    </div>
                    {sinifSecimi && (
                      <Button size="sm" className="w-full bg-blue-600 hover:bg-blue-700" onClick={() => pdfOlustur("baski")} disabled={!!calisiyor || !plan.sayfalar.length}>
                        <Printer className="h-4 w-4 mr-1" />
                        {calisiyor === "baski" ? "Hazırlanıyor…" : `${sinifSecimi}. sınıf baskı PDF'i (${plan.sayfalar.length} sayfa)`}
                      </Button>
                    )}
                  </div>
                  {derslikSirasi && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-slate-600">
                        Derslik paketleri{sinifSecimi ? ` (${sinifSecimi}. sınıf)` : ""} · {paketler.length} derslik
                      </p>
                      {!paketler.length && <p className="text-xs text-slate-500">Basılacak derslik yok. Önce öğrencileri dersliklere yerleştirin.</p>}
                      <div className="max-h-[360px] overflow-auto rounded-md border divide-y">
                        {paketler.map((p) => {
                          const g = gozetmenleri(p.salonId)
                          const ad = `${oturumEtiketi(p.oturum)} ${p.salonAd}`
                          return (
                            <div key={`${p.oturum}-${p.salonId}`} className="flex items-center gap-2 p-2 text-xs">
                              <div className="min-w-0 flex-1">
                                <div className="font-medium text-slate-800 truncate">{p.salonAd}</div>
                                <div className="text-slate-500 truncate">
                                  {oturumEtiketi(p.oturum)} · {g.length ? g.join(", ") : "gözetmen yok"}
                                </div>
                                <div className="text-slate-500 tabular-nums">
                                  {p.sayfa} form · {"tüm PDF'te"} {p.ilk + 1}–{p.ilk + p.sayfa}. sayfa
                                </div>
                                {eksikler.get(p.salonId) ? (
                                  <div className="text-amber-700">{eksikler.get(p.salonId)} {'öğrencinin formu basılmıyor; nedeni "basılamayacak" listesinde'}</div>
                                ) : null}
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 shrink-0"
                                disabled={!!calisiyor}
                                onClick={() => pdfOlustur("baski", { sayfalar: plan.sayfalar.slice(p.ilk, p.ilk + p.sayfa), ad })}
                              >
                                <FileDown className="h-3.5 w-3.5 mr-1" /> {calisiyor === `paket:${ad}` ? "…" : "PDF"}
                              </Button>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  <Input placeholder="Ad, TC veya okul ara" value={arama} onChange={(e) => setArama(e.target.value)} />
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={sadeceSecili} onChange={(e) => { setSadeceSecili(e.target.checked); setOnizlemeIdx(0) }} />
                      Sadece işaretlileri bas ({secili.size})
                    </label>
                    {secili.size > 0 && <button className="underline" onClick={() => setSecili(new Set())}>İşaretleri temizle</button>}
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="max-h-[900px] overflow-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-slate-600">
                        <tr>
                          <th className="p-2 w-6" />
                          <th className="p-2 text-left">#</th>
                          <th className="p-2 text-left">Öğrenci</th>
                          <th className="p-2 text-left">Sınıf</th>
                          {(ayar.salon.aktif || derslikSirasi) && <th className="p-2 text-left">{derslikSirasi ? "Derslik/Sıra" : "Salon/Sıra"}</th>}
                          {ayar.sinavNo.tur !== "yok" && <th className="p-2 text-left">No</th>}
                          {ayar.kitapcik.tur !== "yok" && <th className="p-2 text-left">Kit.</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {listelenen.map(({ s, i }) => (
                          <tr
                            key={s.basvuru.id}
                            className={`border-t cursor-pointer ${i === onizlemeIdx ? "bg-blue-50" : s.icerik.uyarilar.length ? "bg-amber-50" : "hover:bg-slate-50"}`}
                            onClick={() => setOnizlemeIdx(i)}
                            title={s.icerik.uyarilar.join("\n")}
                          >
                            <td className="p-2" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={secili.has(s.basvuru.id)}
                                onChange={(e) => {
                                  const y = new Set(secili)
                                  if (e.target.checked) y.add(s.basvuru.id)
                                  else y.delete(s.basvuru.id)
                                  setSecili(y)
                                }}
                              />
                            </td>
                            <td className="p-2 text-slate-500 tabular-nums">{i + 1}</td>
                            <td className="p-2">
                              <div className="font-medium text-slate-800">{s.basvuru.ogrenciAdSoyad}</div>
                              <div className="text-slate-500 truncate max-w-[200px]">{s.degerler.okul} · {oturumEtiketi(s.oturum)}</div>
                            </td>
                            <td className="p-2 whitespace-nowrap">{s.degerler.sinifSube}</td>
                            {(ayar.salon.aktif || derslikSirasi) && <td className="p-2 whitespace-nowrap">{derslikSirasi ? `${s.derslik?.salonAd ?? ""} / ${s.derslik?.sira ?? ""}` : s.degerler.salonSira}</td>}
                            {ayar.sinavNo.tur !== "yok" && <td className="p-2 tabular-nums">{s.degerler.sinavNo}</td>}
                            {ayar.kitapcik.tur !== "yok" && <td className="p-2">{s.degerler.kitapcik}</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
