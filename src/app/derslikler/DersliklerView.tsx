"use client"

import { useCallback, useEffect, useState } from "react"
import { Building2, DoorOpen, ListPlus, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { hataMesaji, istek, secimSinifi } from "@/lib/derslik/istemci"
import { DERSLIK_TURLERI, derslikTuruAdi, type BlokDto, type DerslikDto } from "@/lib/derslik/tipler"
import { notify } from "@/lib/notify"

type Form = { id?: string; ad: string; blokId: string; kat: string; tur: string; kontenjan: string; sinavKontenjan: string; siraNo: string; aktif: boolean; notlar: string }
const BOS: Form = { ad: "", blokId: "", kat: "", tur: "DERSLIK", kontenjan: "", sinavKontenjan: "", siraNo: "", aktif: true, notlar: "" }
const BOS_TOPLU = { onEk: "Derslik", bas: "1", son: "", blokId: "", kat: "", tur: "DERSLIK", kontenjan: "", sinavKontenjan: "" }

function TurSecimi({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return (
    <select id={id} className={`${secimSinifi} w-full`} value={value} onChange={(e) => onChange(e.target.value)}>
      {DERSLIK_TURLERI.map((t) => (
        <option key={t.id} value={t.id}>
          {t.ad}
        </option>
      ))}
    </select>
  )
}

function BlokSecimi({ value, onChange, id, bloklar }: { value: string; onChange: (v: string) => void; id: string; bloklar: BlokDto[] }) {
  if (!bloklar.length) return null
  return (
    <div className="col-span-2 space-y-1">
      <Label htmlFor={id}>Blok</Label>
      <select id={id} required className={`${secimSinifi} w-full`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Blok seçin</option>
        {bloklar.map((b) => (
          <option key={b.id} value={b.id}>
            {b.ad}
          </option>
        ))}
      </select>
    </div>
  )
}

export default function DersliklerView() {
  const [bloklar, setBloklar] = useState<BlokDto[]>([])
  const [blokForm, setBlokForm] = useState<{ id?: string; ad: string } | null>(null)
  const [liste, setListe] = useState<DerslikDto[] | null>(null)
  const [hata, setHata] = useState("")
  const [form, setForm] = useState<Form | null>(null)
  const [toplu, setToplu] = useState<typeof BOS_TOPLU | null>(null)
  const [mesgul, setMesgul] = useState(false)

  const yukle = useCallback(async () => {
    try {
      const v = await istek<{ derslikler: DerslikDto[]; bloklar: BlokDto[] }>("/api/derslikler")
      setBloklar(v.bloklar)
      setListe(v.derslikler)
      setHata("")
    } catch (e) {
      setHata(hataMesaji(e))
    }
  }, [])
  useEffect(() => {
    void yukle()
  }, [yukle])

  const calistir = async (is: () => Promise<string>) => {
    setMesgul(true)
    try {
      notify(await is(), "success")
      setForm(null)
      setToplu(null)
      setBlokForm(null)
      await yukle()
    } catch (e) {
      notify(hataMesaji(e), "error")
    } finally {
      setMesgul(false)
    }
  }

  const kaydet = (f: Form) =>
    calistir(async () => {
      // Sınav kontenjanı boşsa normal kontenjan kullanılır
      const veri = { ...f, kontenjan: Number(f.kontenjan), sinavKontenjan: Number(f.sinavKontenjan || f.kontenjan), siraNo: Number(f.siraNo) || 0 }
      if (f.id) await istek(`/api/derslikler/${f.id}`, "PUT", veri)
      else await istek("/api/derslikler", "POST", { derslikler: [veri] })
      return f.id ? "Derslik güncellendi" : "Derslik eklendi"
    })

  const topluAdet = toplu ? Number(toplu.son) - Number(toplu.bas) + 1 : 0
  const topluGecerli = !!toplu && toplu.bas !== "" && toplu.son !== "" && Number.isInteger(topluAdet) && topluAdet >= 1 && topluAdet <= 100
  const topluEkle = (t: typeof BOS_TOPLU) =>
    calistir(async () => {
      const derslikler = Array.from({ length: topluAdet }, (_, i) => ({
        ad: `${t.onEk.trim()} ${Number(t.bas) + i}`.trim(),
        blokId: t.blokId,
        kat: t.kat,
        tur: t.tur,
        kontenjan: Number(t.kontenjan),
        sinavKontenjan: Number(t.sinavKontenjan || t.kontenjan),
      }))
      const r = await istek<{ eklenen: number }>("/api/derslikler", "POST", { derslikler })
      return `${r.eklenen} derslik eklendi`
    })

  const sil = (d: DerslikDto) => {
    if (!window.confirm(`"${d.ad}" silinsin mi?`)) return
    void calistir(async () => {
      await istek(`/api/derslikler/${d.id}`, "DELETE")
      return "Derslik silindi"
    })
  }

  const blokKaydet = (f: { id?: string; ad: string }) =>
    calistir(async () => {
      if (f.id) await istek(`/api/derslikler/bloklar/${f.id}`, "PUT", { ad: f.ad })
      else await istek("/api/derslikler/bloklar", "POST", { ad: f.ad })
      return f.id ? "Blok güncellendi" : "Blok eklendi"
    })

  const blokSil = (b: BlokDto) => {
    if (!window.confirm(`"${b.ad}" bloğu silinsin mi?`)) return
    void calistir(async () => {
      await istek(`/api/derslikler/bloklar/${b.id}`, "DELETE")
      return "Blok silindi"
    })
  }

  // Boş bloklar da görünür; bloğu seçilmemiş derslikler sonda
  const gruplar = [
    ...bloklar.map((b) => ({ blok: b as BlokDto | null, derslikler: (liste ?? []).filter((d) => d.blokId === b.id) })),
    { blok: null, derslikler: (liste ?? []).filter((d) => !d.blokId) },
  ].filter((g) => g.blok || g.derslikler.length)
  const tekBlok = bloklar.length === 1 ? bloklar[0].id : ""

  const aktifler = (liste ?? []).filter((d) => d.aktif)
  const toplam = (ds: DerslikDto[], k: "kontenjan" | "sinavKontenjan") => ds.reduce((t, d) => t + (d.aktif ? d[k] : 0), 0)

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 p-3 sm:p-4 md:p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800">
              <DoorOpen className="h-6 w-6 text-blue-600" /> Derslikler
            </h1>
            <p className="text-sm text-slate-600">Okulun dersliklerini ve kontenjanlarını tanımlayın.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setBlokForm({ ad: "" })}>
              <Building2 className="mr-1 h-4 w-4" /> Blok ekle
            </Button>
            <Button variant="outline" size="sm" onClick={() => setToplu({ ...BOS_TOPLU, blokId: tekBlok })}>
              <ListPlus className="mr-1 h-4 w-4" /> Toplu ekle
            </Button>
            <Button size="sm" onClick={() => setForm({ ...BOS, blokId: tekBlok })}>
              <Plus className="mr-1 h-4 w-4" /> Derslik ekle
            </Button>
          </div>
        </div>

        <Card>
          <CardContent className="p-0">
            {hata ? (
              <p className="p-6 text-sm text-red-700">{hata}</p>
            ) : !liste ? (
              <div className="flex h-32 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
              </div>
            ) : !gruplar.length ? (
              <p className="p-8 text-center text-sm text-slate-600">
                Henüz derslik yok. Okul bloklara ayrılıyorsa önce &quot;Blok ekle&quot; ile blokları oluşturun. Numaralı derslikleri &quot;Toplu ekle&quot; ile bir seferde girebilirsiniz.
              </p>
            ) : (
              <>
                <p className="border-b px-4 py-3 text-sm text-slate-600">
                  {aktifler.length} aktif derslik · ders kontenjanı {toplam(aktifler, "kontenjan")} · sınav kontenjanı {toplam(aktifler, "sinavKontenjan")}
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs text-slate-600">
                      <tr>
                        <th className="px-4 py-2 font-medium">Derslik</th>
                        <th className="px-4 py-2 font-medium">Kat</th>
                        <th className="px-4 py-2 font-medium">Tür</th>
                        <th className="px-4 py-2 text-right font-medium">Kontenjan</th>
                        <th className="px-4 py-2 text-right font-medium">Sınav kontenjanı</th>
                        <th className="px-4 py-2" />
                      </tr>
                    </thead>
                    {gruplar.map((g) => (
                      <tbody key={g.blok?.id ?? "bloksuz"} className="divide-y border-t">
                        {bloklar.length > 0 && (
                          <tr className="bg-blue-50">
                            <th scope="rowgroup" colSpan={5} className="px-4 py-2 text-left">
                              <span className="font-semibold text-slate-800">{g.blok?.ad ?? "Bloğu seçilmemiş"}</span>
                              <span className="ml-2 text-xs font-normal text-slate-600">
                                {g.derslikler.length ? `${g.derslikler.length} derslik · sınav kontenjanı ${toplam(g.derslikler, "sinavKontenjan")}` : "Bu blokta derslik yok"}
                              </span>
                            </th>
                            <td className="whitespace-nowrap px-4 py-2 text-right">
                              {g.blok && (
                                <>
                                  <Button variant="ghost" size="sm" aria-label={`${g.blok.ad} bloğunu düzenle`} onClick={() => g.blok && setBlokForm({ id: g.blok.id, ad: g.blok.ad })}>
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button variant="ghost" size="sm" aria-label={`${g.blok.ad} bloğunu sil`} disabled={mesgul} onClick={() => g.blok && blokSil(g.blok)}>
                                    <Trash2 className="h-4 w-4 text-red-600" />
                                  </Button>
                                </>
                              )}
                            </td>
                          </tr>
                        )}
                        {g.derslikler.map((d) => (
                          <tr key={d.id} className={d.aktif ? "" : "bg-slate-50 text-slate-500"}>
                            <td className="px-4 py-2">
                              <span className="font-medium">{d.ad}</span>
                              {!d.aktif && <Badge variant="outline" className="ml-2">Pasif</Badge>}
                              {d.notlar && <span className="block text-xs text-slate-500">{d.notlar}</span>}
                            </td>
                            <td className="px-4 py-2">{d.kat || "—"}</td>
                            <td className="px-4 py-2">{derslikTuruAdi(d.tur)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{d.kontenjan}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{d.sinavKontenjan}</td>
                            <td className="whitespace-nowrap px-4 py-2 text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`${d.ad} düzenle`}
                                onClick={() => setForm({ ...d, blokId: d.blokId ?? "", kontenjan: String(d.kontenjan), sinavKontenjan: String(d.sinavKontenjan), siraNo: String(d.siraNo), notlar: d.notlar ?? "" })}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="sm" aria-label={`${d.ad} sil`} disabled={mesgul} onClick={() => sil(d)}>
                                <Trash2 className="h-4 w-4 text-red-600" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    ))}
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!form} onOpenChange={(a) => !a && setForm(null)}>
        {form && (
          <DialogContent>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void kaydet(form)
              }}
            >
              <DialogHeader>
                <DialogTitle>{form.id ? "Dersliği düzenle" : "Derslik ekle"}</DialogTitle>
                <DialogDescription>Sınav kontenjanı boş bırakılırsa normal kontenjan kullanılır.</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1">
                  <Label htmlFor="d-ad">Derslik adı</Label>
                  <Input id="d-ad" required maxLength={60} autoFocus placeholder="Derslik 4" value={form.ad} onChange={(e) => setForm({ ...form, ad: e.target.value })} />
                </div>
                <BlokSecimi id="d-blok" bloklar={bloklar} value={form.blokId} onChange={(blokId) => setForm({ ...form, blokId })} />
                <div className="space-y-1">
                  <Label htmlFor="d-kat">Kat</Label>
                  <Input id="d-kat" maxLength={40} placeholder="2. kat" value={form.kat} onChange={(e) => setForm({ ...form, kat: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="d-tur">Tür</Label>
                  <TurSecimi id="d-tur" value={form.tur} onChange={(tur) => setForm({ ...form, tur })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="d-kon">Kontenjan</Label>
                  <Input id="d-kon" type="number" min={1} max={1000} required value={form.kontenjan} onChange={(e) => setForm({ ...form, kontenjan: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="d-sin">Sınav kontenjanı</Label>
                  <Input id="d-sin" type="number" min={1} max={1000} placeholder={form.kontenjan} value={form.sinavKontenjan} onChange={(e) => setForm({ ...form, sinavKontenjan: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="d-sira">Liste sırası</Label>
                  <Input id="d-sira" type="number" min={0} max={9999} placeholder="Sona ekle" value={form.siraNo} onChange={(e) => setForm({ ...form, siraNo: e.target.value })} />
                </div>
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input type="checkbox" checked={form.aktif} onChange={(e) => setForm({ ...form, aktif: e.target.checked })} /> Kullanımda
                </label>
                <div className="col-span-2 space-y-1">
                  <Label htmlFor="d-not">Not</Label>
                  <Input id="d-not" maxLength={300} value={form.notlar} onChange={(e) => setForm({ ...form, notlar: e.target.value })} />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForm(null)}>
                  Vazgeç
                </Button>
                <Button type="submit" disabled={mesgul}>
                  Kaydet
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={!!toplu} onOpenChange={(a) => !a && setToplu(null)}>
        {toplu && (
          <DialogContent>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (topluGecerli) void topluEkle(toplu)
              }}
            >
              <DialogHeader>
                <DialogTitle>Toplu derslik ekle</DialogTitle>
                <DialogDescription>Aynı kontenjandaki numaralı derslikleri birlikte ekler. Sonra tek tek düzenleyebilirsiniz.</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1">
                  <Label htmlFor="t-ad">Ad</Label>
                  <Input id="t-ad" required maxLength={50} value={toplu.onEk} onChange={(e) => setToplu({ ...toplu, onEk: e.target.value })} />
                </div>
                <BlokSecimi id="t-blok" bloklar={bloklar} value={toplu.blokId} onChange={(blokId) => setToplu({ ...toplu, blokId })} />
                <div className="space-y-1">
                  <Label htmlFor="t-bas">İlk numara</Label>
                  <Input id="t-bas" type="number" min={0} required value={toplu.bas} onChange={(e) => setToplu({ ...toplu, bas: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="t-son">Son numara</Label>
                  <Input id="t-son" type="number" min={0} required value={toplu.son} onChange={(e) => setToplu({ ...toplu, son: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="t-kat">Kat</Label>
                  <Input id="t-kat" maxLength={40} value={toplu.kat} onChange={(e) => setToplu({ ...toplu, kat: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="t-tur">Tür</Label>
                  <TurSecimi id="t-tur" value={toplu.tur} onChange={(tur) => setToplu({ ...toplu, tur })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="t-kon">Kontenjan</Label>
                  <Input id="t-kon" type="number" min={1} max={1000} required value={toplu.kontenjan} onChange={(e) => setToplu({ ...toplu, kontenjan: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="t-sin">Sınav kontenjanı</Label>
                  <Input id="t-sin" type="number" min={1} max={1000} placeholder={toplu.kontenjan} value={toplu.sinavKontenjan} onChange={(e) => setToplu({ ...toplu, sinavKontenjan: e.target.value })} />
                </div>
              </div>
              <p className="mt-3 text-sm text-slate-600">
                {topluGecerli
                  ? `${topluAdet} derslik eklenecek: ${`${toplu.onEk.trim()} ${toplu.bas}`.trim()}${topluAdet > 1 ? ` … ${`${toplu.onEk.trim()} ${toplu.son}`.trim()}` : ""}`
                  : "Bir seferde en çok 100 derslik eklenebilir."}
              </p>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setToplu(null)}>
                  Vazgeç
                </Button>
                <Button type="submit" disabled={mesgul || !topluGecerli}>
                  Ekle
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={!!blokForm} onOpenChange={(a) => !a && setBlokForm(null)}>
        {blokForm && (
          <DialogContent>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void blokKaydet(blokForm)
              }}
            >
              <DialogHeader>
                <DialogTitle>{blokForm.id ? "Blok adını değiştir" : "Blok ekle"}</DialogTitle>
                <DialogDescription>Blok adı derslik listelerinde ve gözetmen görevlerinde görünür.</DialogDescription>
              </DialogHeader>
              <div className="space-y-1">
                <Label htmlFor="b-ad">Blok adı</Label>
                <Input id="b-ad" required maxLength={40} autoFocus value={blokForm.ad} onChange={(e) => setBlokForm({ ...blokForm, ad: e.target.value })} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setBlokForm(null)}>
                  Vazgeç
                </Button>
                <Button type="submit" disabled={mesgul}>
                  Kaydet
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
