"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { isoDateTR } from "@/lib/dates"
import { hataMesaji, istek } from "@/lib/derslik/istemci"
import { notify } from "@/lib/notify"
import { NO_SHOW_REASONS, RESULT_NOTE_MAX, timeTR, type AppointmentResult, type AppointmentStatus } from "@/lib/renewal-appointments/rules"
import { cn } from "@/lib/utils"
import { dayTitle } from "./shared"

type Result = Exclude<AppointmentStatus, "PLANLANDI">

export type ResultTarget = {
  /** Randevunun PATCH adresi */
  url: string
  result: Result
  /** Pencere "yeni görüşme" bölümü açık başlasın */
  followUp?: boolean
  appointment: AppointmentResult & { id: string; studentName: string; parentName: string; appointmentAt: string; status: AppointmentStatus; hostId: string | null }
}

type Planned = { id: string; hostId: string | null; studentName: string; appointmentAt: string; status: AppointmentStatus }

const TEXT: Record<Result, { title: string; label: string; placeholder: string; save: string; done: string }> = {
  GELDI: { title: "Görüşme sonucu", label: "Görüşmede ne konuşuldu, ne karar verildi? *", placeholder: "Örn. Ücret bilgisi verildi, hafta sonuna kadar karar bildirecekler.", save: "Sonucu kaydet", done: "Görüşme sonucu kaydedildi" },
  GELMEDI: { title: "Veli gelmedi", label: "Gelmeme nedeni *", placeholder: "Yukarıdan seçin ya da yazın", save: "Kaydet", done: "Gelmedi olarak kaydedildi" },
  IPTAL: { title: "Randevuyu iptal et", label: "İptal nedeni", placeholder: "İsteğe bağlı", save: "Randevuyu iptal et", done: "Randevu iptal edildi" },
}

/** Geldi / Gelmedi / İptal: sonuç notu ya da neden, istenirse aynı kişiyle yeni görüşme */
export function ResultDialog({ target, planned, onClose, onSaved }: { target: ResultTarget; planned: readonly Planned[]; onClose: () => void; onSaved: () => void }) {
  const { appointment: a, result } = target
  const text = TEXT[result]
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(a.resultNote ?? "")
  const [again, setAgain] = useState(!!target.followUp)
  const [date, setDate] = useState("")
  const [time, setTime] = useState(timeTR(a.appointmentAt))
  const canFollowUp = result !== "IPTAL" && !a.nextAt

  const sameDay = again && date ? planned.filter((p) => p.id !== a.id && p.hostId === a.hostId && p.status === "PLANLANDI" && isoDateTR(p.appointmentAt) === date) : []
  const clash = sameDay.some((p) => timeTR(p.appointmentAt) === time)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await istek(target.url, "PATCH", { status: result, resultNote: note, followUp: canFollowUp && again ? { date, time } : null })
      notify(canFollowUp && again ? "Kaydedildi, yeni görüşme randevulara eklendi" : text.done, "success")
      onSaved()
    } catch (err) {
      notify(hataMesaji(err), "error")
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent closeOnEscape className="sm:max-w-xl" role="dialog" aria-modal="true" aria-label={text.title}>
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>
            {a.studentName} · {a.parentName} · {dayTitle(isoDateTR(a.appointmentAt))} {timeTR(a.appointmentAt)}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="result-note">{text.label}</Label>
            {result === "GELMEDI" && (
              <div className="flex flex-wrap gap-2">
                {NO_SHOW_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={note === r}
                    onClick={() => setNote(r)}
                    className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors", note === r ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 text-gray-700 hover:border-blue-400")}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
            <Textarea
              id="result-note"
              autoFocus={result !== "GELMEDI"}
              required={result !== "IPTAL"}
              rows={result === "GELDI" ? 5 : 2}
              maxLength={RESULT_NOTE_MAX}
              placeholder={text.placeholder}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {canFollowUp && (
            <div className="rounded-lg border p-3">
              <label className="flex items-center gap-2 text-sm font-medium text-gray-900">
                <input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} />
                {result === "GELDI" ? "Devam görüşmesi ayarlandı" : "Başka bir güne yeni görüşme ayarlandı"}
              </label>
              {again && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="result-date">Yeni tarih *</Label>
                      <Input id="result-date" type="date" required min={isoDateTR()} value={date} onChange={(e) => setDate(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="result-time">Yeni saat *</Label>
                      <Input id="result-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
                    </div>
                  </div>
                  {sameDay.length > 0 && (
                    <p role="status" className={cn("rounded-lg px-3 py-2 text-sm", clash ? "bg-amber-50 text-amber-900" : "bg-gray-50 text-gray-700")}>
                      {clash ? "Bu saatte başka bir randevu var, yine de kaydedebilirsiniz. " : ""}O günün randevuları: {sameDay.map((p) => `${timeTR(p.appointmentAt)} ${p.studentName}`).join(", ")}
                    </p>
                  )}
                  <p className="text-xs text-gray-600">Aynı öğrenci ve veli için yeni randevu oluşturulur, zamanı yaklaşınca hatırlatılır.</p>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" variant={result === "IPTAL" ? "destructive" : "default"} disabled={busy}>
              {busy ? "Kaydediliyor…" : text.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
