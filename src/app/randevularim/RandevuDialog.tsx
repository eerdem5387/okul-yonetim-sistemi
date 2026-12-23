"use client"

import { useEffect, useState } from "react"
import { AppointmentDialog } from "@/app/renewal/randevular/AppointmentDialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { isoDateTR } from "@/lib/dates"
import { hataMesaji, istek, secimSinifi } from "@/lib/derslik/istemci"
import { notify } from "@/lib/notify"
import {
  OWN_CATEGORIES,
  RANDEVU_CATEGORIES,
  RANDEVU_CATEGORY_LABELS,
  type KisiOnerisi,
  type RandevuCategory,
  type RandevuDto,
  type RandevularResponse,
} from "@/lib/randevularim/rules"
import { timeTR, type AppointmentsResponse } from "@/lib/renewal-appointments/rules"
import { cn } from "@/lib/utils"

const LOOKUP_LABEL = {
  ADAY: "Kayıtlı adaylardan bul",
  TEKLIF: "Teklif görüşmelerinden bul",
  VELI: "Öğrencilerden bul",
} as const

type Props = {
  /** Düzenlenen randevu; yoksa yeni randevu */
  editing: RandevuDto | null
  data: RandevularResponse
  initialCategory: RandevuCategory
  /** Sekreterin süzgeçte seçtiği kişi */
  initialHostId: string
  onClose: () => void
  onSaved: () => void
}

/** Yeni randevu (dört tür) ve düzenleme. Kayıt yenilemede mevcut yenileme randevusu penceresi kullanılır. */
export function RandevuDialog(props: Props) {
  const { editing, data, onClose, onSaved } = props
  const [category, setCategory] = useState<RandevuCategory>(editing?.category ?? props.initialCategory)
  const [renewals, setRenewals] = useState<AppointmentsResponse | null>(null)
  const defaultHostId = props.initialHostId || (data.hosts.length === 1 ? data.hosts[0].id : "")

  useEffect(() => {
    if (category !== "KAYIT" || renewals) return
    istek<AppointmentsResponse>("/api/renewal-appointments")
      .then((r) => {
        if (!editing && !r.period) {
          notify("Açık bir kayıt yenileme dönemi yok", "warning")
          setCategory("ADAY")
          return
        }
        setRenewals(r)
      })
      .catch((e) => {
        notify(hataMesaji(e), "error")
        onClose()
      })
  }, [category, renewals, editing, onClose])

  const categories = editing ? OWN_CATEGORIES : RANDEVU_CATEGORIES
  const picker = (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Görüşme türü *</legend>
      <div className={cn("grid grid-cols-2 gap-2", categories.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={category === c}
            onClick={() => setCategory(c)}
            className={cn(
              "rounded-lg border px-2 py-2 text-sm font-medium transition-colors",
              category === c ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 text-gray-700 hover:border-blue-300"
            )}
          >
            {RANDEVU_CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
    </fieldset>
  )

  if (category === "KAYIT" && renewals) {
    return (
      <AppointmentDialog
        target={editing?.renewal ? { appointment: editing.renewal } : { student: null }}
        waiting={renewals.waiting}
        appointments={renewals.appointments}
        hosts={data.hosts}
        defaultHostId={defaultHostId}
        hostRequired
        top={editing ? undefined : picker}
        onClose={onClose}
        onSaved={onSaved}
      />
    )
  }
  return <OwnRandevuDialog {...props} category={category} picker={picker} defaultHostId={defaultHostId} />
}

function OwnRandevuDialog({
  editing,
  data,
  category,
  picker,
  defaultHostId,
  onClose,
  onSaved,
}: Props & { category: RandevuCategory; picker: React.ReactNode; defaultHostId: string }) {
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState(() => ({
    hostId: editing?.hostId ?? defaultHostId,
    studentId: editing?.studentId ?? null,
    studentName: editing?.studentName ?? "",
    grade: editing?.grade ?? "",
    parentName: editing?.parentName ?? "",
    parentPhone: editing?.parentPhone ?? "",
    // Gelinmeyen randevu ertelenirken yeni gün seçilmeli
    date: editing && editing.status !== "GELMEDI" ? isoDateTR(editing.appointmentAt) : "",
    time: editing ? timeTR(editing.appointmentAt) : "",
    note: editing?.note ?? "",
  }))
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  const hostOptions = editing && !data.hosts.some((h) => h.id === editing.hostId) ? [{ id: editing.hostId, name: editing.hostName, department: "" }, ...data.hosts] : data.hosts
  // Seçilen kişinin o günkü programı: sekreter boş saati buradan görür
  const sameDay = form.hostId && form.date ? data.appointments.filter((a) => a.id !== editing?.id && a.hostId === form.hostId && a.status === "PLANLANDI" && isoDateTR(a.appointmentAt) === form.date) : []
  const clash = sameDay.some((a) => timeTR(a.appointmentAt) === form.time)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await istek(editing ? `/api/randevularim/${editing.id}` : "/api/randevularim", editing ? "PATCH" : "POST", { ...form, studentId: category === "VELI" ? form.studentId : null, category })
      notify(editing ? "Randevu güncellendi" : "Randevu oluşturuldu", "success")
      onSaved()
    } catch (err) {
      notify(hataMesaji(err), "error")
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent closeOnEscape className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{!editing ? "Yeni randevu" : editing.status === "GELMEDI" ? "Randevuyu ertele" : "Randevuyu düzenle"}</DialogTitle>
          <DialogDescription>Görüşmenin kiminle, hangi gün ve saatte yapılacağı.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          {picker}
          {data.canAssign && (
            <div className="space-y-1">
              <Label htmlFor="randevu-host">Kimin adına *</Label>
              <select id="randevu-host" required className={`${secimSinifi} w-full`} value={form.hostId} onChange={(e) => set({ hostId: e.target.value })}>
                <option value="">Seçin</option>
                {hostOptions.map((h) => (
                  <option key={h.id} value={h.id}>
                    {[h.name, h.department].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            </div>
          )}
          {category !== "KAYIT" && !editing && <Lookup key={category} category={category} onPick={set} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="randevu-student">Öğrenci adı *</Label>
              <Input id="randevu-student" required maxLength={120} value={form.studentName} onChange={(e) => set({ studentName: e.target.value, studentId: null })} />
              {category === "VELI" && form.studentId && <p className="text-xs text-green-700">Öğrenci kaydına bağlı: görüşme sonucu Veli Görüşmeleri’ne de işlenir.</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="randevu-grade">Sınıf</Label>
              <Input id="randevu-grade" maxLength={40} value={form.grade} onChange={(e) => set({ grade: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="randevu-parent">Veli adı *</Label>
              <Input id="randevu-parent" required maxLength={120} value={form.parentName} onChange={(e) => set({ parentName: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="randevu-phone">Telefon</Label>
              <Input id="randevu-phone" type="tel" maxLength={30} value={form.parentPhone} onChange={(e) => set({ parentPhone: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="randevu-date">Tarih *</Label>
              <Input id="randevu-date" type="date" required value={form.date} onChange={(e) => set({ date: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="randevu-time">Saat *</Label>
              <Input id="randevu-time" type="time" required value={form.time} onChange={(e) => set({ time: e.target.value })} />
            </div>
          </div>
          {sameDay.length > 0 && (
            <p role="status" className={cn("rounded-lg px-3 py-2 text-sm", clash ? "bg-amber-50 text-amber-900" : "bg-gray-50 text-gray-700")}>
              {clash ? "Bu saatte başka bir randevu var, yine de kaydedebilirsiniz. " : ""}
              O günün randevuları: {sameDay.map((a) => `${timeTR(a.appointmentAt)} ${a.studentName}`).join(", ")}
            </p>
          )}
          <div className="space-y-1">
            <Label htmlFor="randevu-note">Not</Label>
            <Textarea id="randevu-note" rows={3} maxLength={1000} value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={busy || category === "KAYIT"}>
              {busy ? "Kaydediliyor…" : "Kaydet"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type Picked = { studentId: string | null; studentName: string; grade: string; parentName: string; parentPhone: string }

/** Kayıtlı aday, teklif ya da öğrenciyi seçince form dolar; kayıtlı olmayan kişi elle yazılır */
function Lookup({ category, onPick }: { category: Exclude<RandevuCategory, "KAYIT">; onPick: (p: Picked) => void }) {
  const [query, setQuery] = useState("")
  const [found, setFound] = useState<KisiOnerisi[] | null>(null)

  useEffect(() => {
    const q = query.trim()
    let cancelled = false
    const timer = setTimeout(() => {
      if (q.length < 2) return setFound(null)
      istek<KisiOnerisi[]>(`/api/randevularim/kisiler?${new URLSearchParams({ category, q })}`)
        .then((r) => !cancelled && setFound(r))
        .catch((e) => !cancelled && notify(hataMesaji(e), "error"))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, category])

  return (
    <div className="space-y-1">
      <Label htmlFor="randevu-lookup">{LOOKUP_LABEL[category]}</Label>
      <Input id="randevu-lookup" type="search" autoComplete="off" placeholder="Ad soyad yazın, bilgiler dolsun" value={query} onChange={(e) => setQuery(e.target.value)} />
      {found && (
        <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
          {!found.length && <li className="px-3 py-2 text-sm text-gray-600">Kayıt bulunamadı, bilgileri aşağıya yazabilirsiniz.</li>}
          {found.flatMap((k) =>
            (k.parents.length ? k.parents : [{ name: "", phone: "" }]).map((p, i) => (
              <li key={`${k.id}-${i}`}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-sm hover:bg-blue-50 focus:bg-blue-50 focus:outline-none"
                  onClick={() => {
                    onPick({ studentId: category === "VELI" ? k.id : null, studentName: k.studentName, grade: k.grade, parentName: p.name, parentPhone: p.phone })
                    setQuery("")
                    setFound(null)
                  }}
                >
                  <span className="font-medium text-gray-900">{k.studentName}</span> <span className="text-gray-500">{k.grade}</span>
                  <span className="block text-xs text-gray-600">{[p.name && `Veli: ${p.name}`, p.phone].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
