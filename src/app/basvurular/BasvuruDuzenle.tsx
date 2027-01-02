"use client"

import { useEffect, useState } from "react"
import { Save, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { notify } from "@/lib/notify"
import { AKTIF_BURSLULUK_DONEM, AKTIF_OTURUMLAR, OTURUM_KONTENJANLARI, sinavOturumuEtiketi } from "@/lib/bursluluk"
import {
  BASVURU_ALANLARI,
  BASVURU_SINIFLARI,
  basvuruDuzeltmesi,
  type BasvuruAlani,
  type BasvuruDegerleri,
  type BasvuruHatalari,
} from "@/lib/basvuru-duzenleme"
import { MESLEKLER, OKULLAR, RIZE_MAHALLELER } from "@/lib/basvuru-listeleri"

type Kayit = { id: string; donem: string } & Partial<BasvuruDegerleri>

const SELECT = "h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900"

/** Başvuru bilgilerini düzeltme penceresi. `key={kayit.id}` ile kullanılmalıdır. */
export function BasvuruDuzenle<T extends Kayit>({
  kayit,
  onClose,
  onSaved,
}: {
  kayit: T
  onClose: () => void
  onSaved: (basvuru: T) => void
}) {
  const [ilk] = useState<BasvuruDegerleri>(
    () => Object.fromEntries(BASVURU_ALANLARI.map((a) => [a, kayit[a] ?? ""])) as BasvuruDegerleri
  )
  const [deger, setDeger] = useState(ilk)
  const [hatalar, setHatalar] = useState<BasvuruHatalari>({})
  const [genelHata, setGenelHata] = useState("")
  const [kaydediyor, setKaydediyor] = useState(false)
  // Kontenjanı sınırlı oturumların kalan yerleri (bu başvuru hariç)
  const [kalanYer, setKalanYer] = useState<Record<string, number>>({})

  useEffect(() => {
    if (kayit.donem !== AKTIF_BURSLULUK_DONEM) return
    let iptal = false
    fetch(`/api/basvurular/kontenjan?haric=${encodeURIComponent(kayit.id)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!iptal && d?.kalan) setKalanYer(d.kalan) })
      .catch(() => {})
    return () => { iptal = true }
  }, [kayit.id, kayit.donem])

  const degisti = BASVURU_ALANLARI.some((a) => deger[a] !== ilk[a])
  const aktifDonem = kayit.donem === AKTIF_BURSLULUK_DONEM
  const oturumAnahtari =
    AKTIF_OTURUMLAR.find((o) => o.gun === deger.sinavGunu && o.oturum === deger.oturum)?.key ?? ""

  const yaz = (yeni: Partial<BasvuruDegerleri>) => {
    setDeger((onceki) => ({ ...onceki, ...yeni }))
    setHatalar((onceki) => {
      const kalan = { ...onceki }
      for (const alan of Object.keys(yeni) as BasvuruAlani[]) delete kalan[alan]
      return kalan
    })
  }

  const kapat = () => {
    if (kaydediyor) return
    if (degisti && !confirm("Kaydedilmemiş değişiklikler silinecek. Kapatılsın mı?")) return
    onClose()
  }

  const kaydet = async (e: React.FormEvent) => {
    e.preventDefault()
    if (kaydediyor) return
    const degisen = Object.fromEntries(
      BASVURU_ALANLARI.filter((a) => deger[a] !== ilk[a]).map((a) => [a, deger[a]])
    )
    const kontrol = basvuruDuzeltmesi({ ...ilk, donem: kayit.donem }, degisen)
    if (!kontrol.ok) {
      setHatalar(kontrol.hatalar)
      setGenelHata("Lütfen işaretli alanları düzeltin.")
      return
    }
    setKaydediyor(true)
    setGenelHata("")
    try {
      const res = await fetch(`/api/basvurular/${kayit.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(degisen),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setHatalar(data.alanlar ?? {})
        setGenelHata(data.error || "Başvuru güncellenemedi.")
        return
      }
      notify("Başvuru güncellendi")
      onSaved(data.basvuru)
    } catch {
      setGenelHata("Sunucuya ulaşılamadı. Tekrar deneyin.")
    } finally {
      setKaydediyor(false)
    }
  }

  const alan = (
    ad: BasvuruAlani,
    etiket: string,
    ek: { liste?: string; tel?: boolean; genis?: boolean; max?: number } = {}
  ) => (
    <div className={ek.genis ? "sm:col-span-2" : undefined}>
      <Label htmlFor={`duzenle-${ad}`}>{etiket}</Label>
      <Input
        id={`duzenle-${ad}`}
        value={deger[ad]}
        onChange={(e) => yaz({ [ad]: e.target.value })}
        list={ek.liste}
        inputMode={ek.tel ? "numeric" : undefined}
        maxLength={ek.max}
        autoComplete="off"
        aria-invalid={Boolean(hatalar[ad])}
        className={hatalar[ad] ? "border-red-500" : undefined}
      />
      {hatalar[ad] ? <p className="mt-1 text-xs text-red-600">{hatalar[ad]}</p> : null}
    </div>
  )

  const bolum = (baslik: string, icerik: React.ReactNode) => (
    <fieldset className="rounded-lg border border-gray-200 bg-white p-4">
      <legend className="px-1 text-sm font-semibold text-gray-900">{baslik}</legend>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{icerik}</div>
    </fieldset>
  )

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Başvuruyu düzenle"
    >
      <form
        onSubmit={kaydet}
        noValidate
        className="flex h-[100dvh] w-full max-w-3xl flex-col bg-gray-50 sm:h-auto sm:max-h-[90vh] sm:rounded-lg sm:shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b bg-white px-4 py-3 sm:rounded-t-lg sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-gray-900">Başvuruyu Düzenle</h2>
            <p className="break-words text-sm text-gray-500">{ilk.ogrenciAdSoyad}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={kapat} aria-label="Kapat">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          {bolum("Öğrenci", <>
            {alan("ogrenciAdSoyad", "Ad Soyad")}
            {alan("ogrenciTc", "TC Kimlik No", { tel: true, max: 11 })}
            {alan("okul", "Okul", { liste: "duzenle-okullar", genis: true })}
            <div>
              <Label htmlFor="duzenle-ogrenciSinifi">Sınıf</Label>
              <select
                id="duzenle-ogrenciSinifi"
                value={deger.ogrenciSinifi}
                onChange={(e) => yaz({ ogrenciSinifi: e.target.value })}
                className={SELECT}
              >
                {BASVURU_SINIFLARI.includes(ilk.ogrenciSinifi) ? null : (
                  <option value={ilk.ogrenciSinifi}>{ilk.ogrenciSinifi}</option>
                )}
                {BASVURU_SINIFLARI.map((s) => <option key={s}>{s}</option>)}
              </select>
              {hatalar.ogrenciSinifi ? <p className="mt-1 text-xs text-red-600">{hatalar.ogrenciSinifi}</p> : null}
            </div>
            {aktifDonem ? (
              <div>
                <Label htmlFor="duzenle-oturum">Sınav Oturumu</Label>
                <select
                  id="duzenle-oturum"
                  value={oturumAnahtari}
                  onChange={(e) => {
                    const o = AKTIF_OTURUMLAR.find((x) => x.key === e.target.value)
                    yaz(o ? { sinavGunu: o.gun, oturum: o.oturum } : { sinavGunu: ilk.sinavGunu, oturum: ilk.oturum })
                  }}
                  className={SELECT}
                >
                  {AKTIF_OTURUMLAR.some((o) => o.gun === ilk.sinavGunu && o.oturum === ilk.oturum) ? null : (
                    <option value="">{sinavOturumuEtiketi(ilk.sinavGunu, ilk.oturum)}</option>
                  )}
                  {AKTIF_OTURUMLAR.map((o) => {
                    const kalan = OTURUM_KONTENJANLARI[o.key] !== undefined ? kalanYer[o.key] : undefined
                    const kendisi = o.gun === ilk.sinavGunu && o.oturum === ilk.oturum
                    return (
                      <option key={o.key} value={o.key} disabled={kalan === 0 && !kendisi}>
                        {sinavOturumuEtiketi(o.gun, o.oturum)}
                        {kalan === undefined ? "" : kalan === 0 ? " — kontenjan dolu" : ` — son ${kalan} kontenjan`}
                      </option>
                    )
                  })}
                </select>
                {hatalar.sinavGunu ? <p className="mt-1 text-xs text-red-600">{hatalar.sinavGunu}</p> : null}
              </div>
            ) : alan("sinavGunu", "Sınav Günü")}
          </>)}
          {bolum("Anne", <>
            {alan("anneAdSoyad", "Ad Soyad")}
            {alan("anneCepTel", "Telefon", { tel: true })}
            {alan("anneMeslek", "Meslek", { liste: "duzenle-meslekler" })}
            {ilk.anneIsAdresi ? alan("anneIsAdresi", "İş Adresi") : null}
          </>)}
          {bolum("Baba", <>
            {alan("babaAdSoyad", "Ad Soyad")}
            {alan("babaCepTel", "Telefon", { tel: true })}
            {alan("babaMeslek", "Meslek", { liste: "duzenle-meslekler" })}
            {ilk.babaIsAdresi ? alan("babaIsAdresi", "İş Adresi") : null}
          </>)}
          {bolum("Adres ve e-posta", <>
            {alan("adresIl", "İl")}
            {alan("adresIlce", "İlçe", { liste: "duzenle-ilceler" })}
            {alan("adresMahalle", "Mahalle / Köy", { liste: "duzenle-mahalleler" })}
            {alan("email", "E-posta")}
            {alan("adresDetay", "Adres Detayı", { genis: true })}
          </>)}
          <datalist id="duzenle-okullar">{OKULLAR.map((v) => <option key={v} value={v} />)}</datalist>
          <datalist id="duzenle-meslekler">{MESLEKLER.map((v) => <option key={v} value={v} />)}</datalist>
          <datalist id="duzenle-ilceler">{Object.keys(RIZE_MAHALLELER).map((v) => <option key={v} value={v} />)}</datalist>
          <datalist id="duzenle-mahalleler">
            {(RIZE_MAHALLELER[deger.adresIlce] ?? []).map((v) => <option key={v} value={v} />)}
          </datalist>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-white px-4 py-3 sm:rounded-b-lg sm:px-6">
          {genelHata ? <p role="alert" className="mr-auto text-sm text-red-600">{genelHata}</p> : null}
          <Button type="button" variant="outline" onClick={kapat} disabled={kaydediyor}>Vazgeç</Button>
          <Button type="submit" disabled={!degisti || kaydediyor}>
            <Save className="mr-2 h-4 w-4" />
            {kaydediyor ? "Kaydediliyor..." : "Kaydet"}
          </Button>
        </div>
      </form>
    </div>
  )
}
