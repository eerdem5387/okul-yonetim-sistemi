"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { hataMesaji, istek } from "@/lib/derslik/istemci"
import type { GozetmenAdayi, SinavSalonuDto } from "@/lib/derslik/tipler"
import { notify } from "@/lib/notify"

/** Dersliğin gözetmenlerini seçtirir. Yalnızca açıkken bağlanır. */
export function GozetmenPenceresi({ salon, salonlar, oturum, onKapat, onKaydedildi }: {
  salon: SinavSalonuDto
  salonlar: SinavSalonuDto[]
  oturum: string
  onKapat: () => void
  onKaydedildi: () => Promise<void>
}) {
  const [adaylar, setAdaylar] = useState<GozetmenAdayi[] | null>(null)
  const [secili, setSecili] = useState(() => new Set(salon.gozetmenler.map((g) => g.staffId)))
  const [arama, setArama] = useState("")
  const [mesgul, setMesgul] = useState(false)

  useEffect(() => {
    let iptal = false
    istek<{ adaylar: GozetmenAdayi[] }>(`/api/bursluluk-derslik/gozetmen?oturum=${oturum}`)
      .then((r) => !iptal && setAdaylar(r.adaylar))
      .catch((e) => {
        if (iptal) return
        notify(hataMesaji(e), "error")
        setAdaylar([])
      })
    return () => {
      iptal = true
    }
  }, [oturum])

  const baskaYerde = new Map(salonlar.filter((s) => s.id !== salon.id).flatMap((s) => s.gozetmenler.map((g) => [g.staffId, s.ad] as const)))
  const kucuk = (s: string) => s.toLocaleLowerCase("tr-TR")
  const gorunen = (adaylar ?? []).filter((a) => kucuk(`${a.ad} ${a.brans}`).includes(kucuk(arama.trim())))

  const kaydet = async () => {
    const kalkan = salon.gozetmenler.filter((g) => g.yayinda && !secili.has(g.staffId))
    if (kalkan.length && !window.confirm(`${kalkan.map((g) => g.ad).join(", ")} görevden alınacak ve bildirim gidecek. Devam edilsin mi?`)) return
    setMesgul(true)
    try {
      await istek("/api/bursluluk-derslik/gozetmen", "PUT", { salonId: salon.id, staffIds: [...secili] })
      await onKaydedildi()
      onKapat()
    } catch (e) {
      notify(hataMesaji(e), "error")
      setMesgul(false)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && onKapat()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{salon.ad} gözetmenleri</DialogTitle>
          <DialogDescription>Görev, yayınlayana kadar öğretmene görünmez.</DialogDescription>
        </DialogHeader>
        <Input placeholder="Öğretmen ya da branş ara" aria-label="Öğretmen ara" value={arama} onChange={(e) => setArama(e.target.value)} />
        <div className="mt-3 max-h-[45vh] divide-y overflow-y-auto rounded-md border">
          {!adaylar ? (
            <div className="flex h-24 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            </div>
          ) : !gorunen.length ? (
            <p className="p-4 text-sm text-slate-600">Öğretmen bulunamadı.</p>
          ) : (
            gorunen.map((a) => {
              const yer = baskaYerde.get(a.id)
              const kapali = !secili.has(a.id) && (!!yer || a.izinli)
              const durum = yer ? `Bu oturumda ${yer} dersliğinde` : a.izinli ? "O gün izinli" : a.izinBekliyor ? "İzin talebi onay bekliyor" : a.gorevSayisi ? `Toplam ${a.gorevSayisi} görev` : ""
              return (
                <label key={a.id} className={`flex items-center gap-3 px-3 py-2 text-sm ${kapali ? "text-slate-400" : "cursor-pointer hover:bg-slate-50"}`}>
                  <input
                    type="checkbox"
                    disabled={kapali}
                    checked={secili.has(a.id)}
                    onChange={(e) => {
                      const y = new Set(secili)
                      if (e.target.checked) y.add(a.id)
                      else y.delete(a.id)
                      setSecili(y)
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{a.ad}</span>
                    {a.brans && <span className="block truncate text-xs text-slate-500">{a.brans}</span>}
                  </span>
                  {durum && <span className={`text-right text-xs ${a.izinli || a.izinBekliyor ? "text-amber-700" : "text-slate-500"}`}>{durum}</span>}
                </label>
              )
            })
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onKapat}>
            Vazgeç
          </Button>
          <Button disabled={mesgul || !adaylar} onClick={() => void kaydet()}>
            Kaydet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
