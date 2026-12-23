"use client"

import { useState } from "react"
import { StudentPicker } from "@/components/registration/StudentPicker"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { isoDateTR } from "@/lib/dates"
import { hataMesaji, istek, secimSinifi } from "@/lib/derslik/istemci"
import { notify } from "@/lib/notify"
import {
  PARENT_RELATIONS,
  PARENT_RELATION_LABELS,
  parseAppointmentTime,
  timeTR,
  type AppointmentDto,
  type AppointmentHost,
  type AppointmentParentRelation,
  type WaitingStudentDto,
} from "@/lib/renewal-appointments/rules"
import { cn } from "@/lib/utils"

/** Yeni randevu (öğrenci seçili ya da seçilecek) veya var olan randevunun düzenlenmesi */
export type DialogTarget = { student: WaitingStudentDto | null } | { appointment: AppointmentDto }

const parentOf = (s: WaitingStudentDto, relation: AppointmentParentRelation) =>
  relation === "ANNE"
    ? { parentName: s.motherName, parentPhone: s.motherPhone }
    : relation === "BABA"
      ? { parentName: s.fatherName, parentPhone: s.fatherPhone }
      : { parentName: "", parentPhone: "" }

export function AppointmentDialog({
  target,
  waiting,
  appointments,
  hosts,
  defaultHostId = "",
  hostRequired = false,
  top,
  onClose,
  onSaved,
}: {
  target: DialogTarget
  waiting: WaitingStudentDto[]
  appointments: AppointmentDto[]
  /** Adına randevu verilebilecek yetkililer; boşsa görüşecek kişi elle yazılır */
  hosts: AppointmentHost[]
  defaultHostId?: string
  /** Randevularım ekranında kişi zorunlu: kişisiz randevu o ekranda görünmez */
  hostRequired?: boolean
  /** Formun üstünde gösterilecek içerik (Randevularım ekranındaki tür seçimi) */
  top?: React.ReactNode
  onClose: () => void
  onSaved: () => void
}) {
  const editing = "appointment" in target ? target.appointment : null
  const [student, setStudent] = useState<WaitingStudentDto | null>("student" in target ? target.student : null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState(() =>
    editing
      ? {
          parentRelation: editing.parentRelation,
          parentName: editing.parentName,
          parentPhone: editing.parentPhone ?? "",
          // Gelinmeyen randevu ertelenirken yeni gün seçilmeli
          date: editing.status === "GELMEDI" ? "" : isoDateTR(editing.appointmentAt),
          time: timeTR(editing.appointmentAt),
          hostId: editing.hostId ?? "",
          meetWith: editing.meetWith ?? "",
          note: editing.note ?? "",
        }
      : {
          parentRelation: "ANNE" as AppointmentParentRelation,
          ...(student ? parentOf(student, "ANNE") : { parentName: "", parentPhone: "" }),
          date: "",
          time: "",
          hostId: defaultHostId,
          meetWith: "",
          note: "",
        }
  )
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  const chooseStudent = (s: WaitingStudentDto) => {
    setStudent(s)
    set(parentOf(s, form.parentRelation))
  }
  const chooseRelation = (relation: AppointmentParentRelation) =>
    set({ parentRelation: relation, ...(student ? parentOf(student, relation) : {}) })

  const at = parseAppointmentTime(form.date, form.time)?.getTime()
  const sameTime = at == null ? [] : appointments.filter((a) => a.id !== editing?.id && a.status === "PLANLANDI" && new Date(a.appointmentAt).getTime() === at)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editing && !student) return notify("Öğrenci seçin", "warning")
    setBusy(true)
    try {
      if (editing) await istek(`/api/renewal-appointments/${editing.id}`, "PATCH", form)
      else await istek("/api/renewal-appointments", "POST", { ...form, studentId: student!.id })
      notify(editing ? "Randevu güncellendi" : "Randevu oluşturuldu", "success")
      onSaved()
    } catch (err) {
      notify(hataMesaji(err), "error")
      setBusy(false)
    }
  }

  // Düzenleyenin listesinde olmayan mevcut kişi de seçenekte kalır
  const hostOptions = editing?.hostId && !hosts.some((h) => h.id === editing.hostId) ? [{ id: editing.hostId, name: editing.meetWith ?? "", department: "" }, ...hosts] : hosts

  const title = !editing ? "Yeni randevu" : editing.status === "GELMEDI" ? "Randevuyu ertele" : "Randevuyu düzenle"
  const subject = editing ? { name: editing.studentName, grade: editing.grade } : student ? { name: `${student.firstName} ${student.lastName}`, grade: student.grade } : null

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent closeOnEscape className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Velinin kayıt yenileme için okula geleceği gün ve saat.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          {top}
          {subject ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-blue-50 px-4 py-3">
              <p className="text-sm">
                <span className="font-semibold text-gray-900">{subject.name}</span>
                <span className="ml-2 text-gray-600">{subject.grade}</span>
              </p>
              {!editing && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setStudent(null)}>
                  Değiştir
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="appointment-student">Öğrenci *</Label>
              <StudentPicker id="appointment-student" students={waiting} onSelect={chooseStudent} />
              <p className="text-xs text-gray-500">Kaydını yenileyen veya planlanmış randevusu olan öğrenciler burada çıkmaz.</p>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Veli *</legend>
            <div className="flex gap-2">
              {PARENT_RELATIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={form.parentRelation === r}
                  onClick={() => chooseRelation(r)}
                  className={cn(
                    "flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                    form.parentRelation === r ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 text-gray-700 hover:border-blue-300"
                  )}
                >
                  {PARENT_RELATION_LABELS[r]}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="appointment-parent">Veli adı *</Label>
              <Input id="appointment-parent" required maxLength={120} value={form.parentName} onChange={(e) => set({ parentName: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="appointment-phone">Telefon</Label>
              <Input id="appointment-phone" type="tel" maxLength={30} value={form.parentPhone} onChange={(e) => set({ parentPhone: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="appointment-date">Tarih *</Label>
              <Input id="appointment-date" type="date" required value={form.date} onChange={(e) => set({ date: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="appointment-time">Saat *</Label>
              <Input id="appointment-time" type="time" required value={form.time} onChange={(e) => set({ time: e.target.value })} />
            </div>
          </div>
          {sameTime.length > 0 && (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Bu saatte {sameTime.length} randevu daha var: {sameTime.map((a) => a.studentName).join(", ")}. Yine de kaydedebilirsiniz.
            </p>
          )}
          <div className="space-y-1">
            <Label htmlFor="appointment-meet">Görüşecek kişi{hostRequired && " *"}</Label>
            {hostOptions.length > 0 && (
              <select
                id="appointment-meet"
                required={hostRequired}
                className={`${secimSinifi} w-full`}
                value={form.hostId}
                onChange={(e) => set({ hostId: e.target.value, meetWith: "" })}
              >
                <option value="">{hostRequired ? "Seçin" : "Listede yok (elle yazın)"}</option>
                {hostOptions.map((h) => (
                  <option key={h.id} value={h.id}>
                    {[h.name, h.department].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            )}
            {!form.hostId && !hostRequired && (
              <Input
                id={hostOptions.length ? undefined : "appointment-meet"}
                aria-label="Görüşecek kişinin adı"
                maxLength={120}
                value={form.meetWith}
                onChange={(e) => set({ meetWith: e.target.value })}
              />
            )}
            {form.hostId && (
              <p className="text-xs text-gray-500">Randevu bu kişinin Randevularım sayfasında da görünür.</p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="appointment-note">Not</Label>
            <Textarea id="appointment-note" rows={3} maxLength={1000} placeholder="Telefon görüşmesinin kısa özeti" value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Kaydediliyor…" : "Kaydet"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
