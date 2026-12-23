"use client"

import { useEffect, useMemo, useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { getAuthHeaders } from "@/components/hr/hr-utils"
import { FilterChip } from "@/components/schedules/schedule-ui"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { notify } from "@/lib/notify"
import { addIsoDays, formatWeek, mondayOfIso, weeksBetween } from "@/lib/schedules/weeks"

const API = "/api/schedules/student-weekly-etut"
/** Bu haftadan sonra seçilebilecek hafta sayısı */
const WEEKS_AHEAD = 4
const MAX_WEEKS = 20
const selectClass =
  "h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"

/** Hafta aralığı seçip öğrencilerin haftalık etüt programını (5–12, her sınıf ayrı sayfa) indirir. */
export function StudentWeeklyEtutDialog({ onClose }: { onClose: () => void }) {
  const [meta, setMeta] = useState<{ thisWeek: string; weeks: string[] } | null>(null)
  const [error, setError] = useState("")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const res = await fetch(API, { headers: getAuthHeaders(), cache: "no-store" })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || "Haftalar alınamadı")
        if (!alive) return
        const thisWeek = mondayOfIso(data.today)
        const weeks = weeksBetween(data.firstWeek, addIsoDays(thisWeek, WEEKS_AHEAD * 7))
        setMeta({ thisWeek, weeks })
        setFrom(thisWeek)
        setTo(thisWeek)
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Haftalar alınamadı")
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const presets = useMemo(() => {
    if (!meta) return []
    const prev = addIsoDays(meta.thisWeek, -7)
    const next = addIsoDays(meta.thisWeek, 7)
    return [
      { label: "Geçen hafta", from: prev, to: prev },
      { label: "Bu hafta", from: meta.thisWeek, to: meta.thisWeek },
      { label: "Gelecek hafta", from: next, to: next },
      { label: "Son 4 hafta", from: addIsoDays(meta.thisWeek, -21), to: meta.thisWeek },
    ].filter((p) => meta.weeks.includes(p.from))
  }, [meta])

  const count = from && to ? weeksBetween(from, to).length : 0
  const weekLabel = (w: string) => `${formatWeek(w)}${w === meta?.thisWeek ? " (bu hafta)" : ""}`

  const download = async () => {
    setBusy(true)
    try {
      const res = await fetch(`${API}?from=${from}&to=${to}`, { headers: getAuthHeaders(), cache: "no-store" })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error || "Excel indirilemedi")
      }
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement("a")
      a.href = url
      a.download = `Öğrenci Etüt Programı ${from} - ${addIsoDays(to, 4)}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      onClose()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Excel indirilemedi")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Öğrenci haftalık etüt programı</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          5–12. sınıfların her biri ayrı sayfada; her öğrencinin gün gün ÖÇG&apos;si, konusu ve kulübü yazar.
        </p>
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : !meta ? (
          <div className="flex justify-center py-8 text-gray-500">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <div className="mt-3 space-y-4">
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <FilterChip
                  key={p.label}
                  active={from === p.from && to === p.to}
                  onClick={() => {
                    setFrom(p.from)
                    setTo(p.to)
                  }}
                >
                  {p.label}
                </FilterChip>
              ))}
            </div>
            <div className="grid gap-3">
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Başlangıç haftası
                <select
                  className={selectClass}
                  value={from}
                  disabled={busy}
                  onChange={(e) => {
                    setFrom(e.target.value)
                    if (to < e.target.value) setTo(e.target.value)
                  }}
                >
                  {meta.weeks.map((w) => (
                    <option key={w} value={w}>
                      {weekLabel(w)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Bitiş haftası
                <select className={selectClass} value={to} disabled={busy} onChange={(e) => setTo(e.target.value)}>
                  {meta.weeks
                    .filter((w) => w >= from)
                    .map((w) => (
                      <option key={w} value={w}>
                        {weekLabel(w)}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            {count > MAX_WEEKS && (
              <p className="text-sm text-amber-700">Tek seferde en fazla {MAX_WEEKS} hafta indirilebilir.</p>
            )}
            <Button className="w-full" disabled={busy || count > MAX_WEEKS} onClick={() => void download()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {busy ? "Hazırlanıyor…" : count > 1 ? `${count} haftayı Excel indir` : "Excel indir"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
