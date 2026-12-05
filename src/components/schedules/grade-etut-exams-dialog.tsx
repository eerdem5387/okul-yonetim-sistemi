"use client"
import { notify } from "@/lib/notify"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  UserRound,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getAuthHeaders } from "@/components/hr/hr-utils"
import { TeacherPicker, type PickerTeacher } from "@/components/schedules/schedule-ui"
import {
  DAY_NAMES,
  DENEME_SINAVI_SUBJECT,
  WEEKDAY_INDEXES,
} from "@/lib/schedules/lesson-slots"
import { hasTimeConflict } from "@/lib/schedules/time-conflict"

type EtutSlot = {
  label: string
  startTime: string
  endTime: string
  band: string
}

type ProctorRow = {
  id: string
  teacherId: string
  room: string | null
  teacher: { id: string; firstName: string; lastName: string }
}

export type GradeEtutExamItem = {
  id: string
  grade: number
  dayOfWeek: number
  startTime: string
  endTime: string
  title: string
  notes: string | null
  proctors?: ProctorRow[]
}

type TeacherItem = {
  teacherId: string
  kind: string
  label: string
  detail: string
  dayOfWeek: number
  startTime: string
  endTime: string
}

type Block = {
  key: string
  grade: number
  dayOfWeek: number
  title: string
  notes: string | null
  rows: GradeEtutExamItem[]
  proctors: { teacherId: string; name: string; room: string | null }[]
}

type ProctorDraft = { uid: number; teacherId: string; room: string; autoFocus?: boolean }

type Form = {
  /** Düzenlenen bloğun ilk hâli; null → yeni */
  original: { grade: number; dayOfWeek: number } | null
  grade: number
  dayOfWeek: number
  title: string
  notes: string
  slotKeys: string[]
  proctors: ProctorDraft[]
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged?: () => void
}

const GRADES = [5, 6, 7, 8, 9, 10, 11, 12]
const slotKey = (s: { startTime: string; endTime: string }) => `${s.startTime}|${s.endTime}`

let uidSeq = 1
const newProctor = (teacherId = "", room = ""): ProctorDraft => ({ uid: uidSeq++, teacherId, room })

function bandSlotsFor(etutSlots: EtutSlot[], grade: number) {
  const band = grade <= 8 ? "ortaokul" : "lise"
  const filtered = etutSlots.filter((s) => s.band === band)
  const source = filtered.length > 0 ? filtered : etutSlots
  const seen = new Set<string>()
  return source.filter((s) => {
    const k = slotKey(s)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function GradeEtutExamsDialog({ open, onOpenChange, onChanged }: Props) {
  const [exams, setExams] = useState<GradeEtutExamItem[]>([])
  const [etutSlots, setEtutSlots] = useState<EtutSlot[]>([])
  const [teachers, setTeachers] = useState<PickerTeacher[]>([])
  const [teacherItems, setTeacherItems] = useState<TeacherItem[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<Form | null>(null)
  const formRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [examRes, teacherRes, wideRes] = await Promise.all([
        fetch("/api/schedules/grade-etut-exams", { cache: "no-store" }),
        fetch("/api/staff/pickers?type=teachers-and-counselors", { headers: getAuthHeaders() }),
        fetch("/api/schedules/teachers-wide", { cache: "no-store" }),
      ])
      if (!examRes.ok) throw new Error("fail")
      const data = await examRes.json()
      setExams(Array.isArray(data.exams) ? data.exams : [])
      setEtutSlots(Array.isArray(data.etutSlots) ? data.etutSlots : [])
      const tData = teacherRes.ok ? await teacherRes.json() : { staff: [] }
      setTeachers(Array.isArray(tData.staff) ? tData.staff : [])
      const wData = wideRes.ok ? await wideRes.json() : { items: [] }
      setTeacherItems(Array.isArray(wData.items) ? wData.items : [])
    } catch {
      setExams([])
      setEtutSlots([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) void load()
    else setForm(null)
  }, [open, load])

  const blocks = useMemo<Block[]>(() => {
    const map = new Map<string, GradeEtutExamItem[]>()
    for (const e of exams) {
      const key = `${e.grade}|${e.dayOfWeek}`
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(e)
    }
    return [...map.entries()]
      .map(([key, rows]) => {
        rows.sort((a, b) => a.startTime.localeCompare(b.startTime))
        const proctors = new Map<string, Block["proctors"][number]>()
        for (const r of rows)
          for (const p of r.proctors ?? [])
            if (!proctors.has(p.teacherId))
              proctors.set(p.teacherId, {
                teacherId: p.teacherId,
                name: `${p.teacher.firstName} ${p.teacher.lastName}`.trim(),
                room: p.room,
              })
        return {
          key,
          grade: rows[0].grade,
          dayOfWeek: rows[0].dayOfWeek,
          title: rows[0].title || DENEME_SINAVI_SUBJECT,
          notes: rows[0].notes,
          rows,
          proctors: [...proctors.values()],
        }
      })
      .sort((a, b) => a.grade - b.grade || a.dayOfWeek - b.dayOfWeek)
  }, [exams])

  const formSlots = useMemo(() => (form ? bandSlotsFor(etutSlots, form.grade) : []), [etutSlots, form])

  const startCreate = () => {
    const grade = 12
    setForm({
      original: null,
      grade,
      dayOfWeek: 2,
      title: DENEME_SINAVI_SUBJECT,
      notes: "",
      slotKeys: bandSlotsFor(etutSlots, grade).map(slotKey),
      proctors: [newProctor()],
    })
  }

  const startEdit = (b: Block) => {
    setForm({
      original: { grade: b.grade, dayOfWeek: b.dayOfWeek },
      grade: b.grade,
      dayOfWeek: b.dayOfWeek,
      title: b.title,
      notes: b.notes ?? "",
      slotKeys: b.rows.map(slotKey),
      proctors: b.proctors.length
        ? b.proctors.map((p) => newProctor(p.teacherId, p.room ?? ""))
        : [newProctor()],
    })
  }

  // Form açıldığında (yeni/düzenle) pencerenin başına kaydır
  const formOpenKey = form ? (form.original ? `${form.original.grade}|${form.original.dayOfWeek}` : "new") : null
  useEffect(() => {
    if (formOpenKey) formRef.current?.scrollIntoView({ block: "start" })
  }, [formOpenKey])

  const setGrade = (grade: number) => {
    setForm((f) => {
      if (!f) return f
      const prevBand = f.grade <= 8
      const nextBand = grade <= 8
      // Kademe değişirse etüt saatleri farklı olabilir: yeni kademenin tüm saatleri seçilsin
      const slotKeys = prevBand === nextBand ? f.slotKeys : bandSlotsFor(etutSlots, grade).map(slotKey)
      return { ...f, grade, slotKeys }
    })
  }

  const toggleSlot = (key: string) =>
    setForm((f) =>
      f
        ? { ...f, slotKeys: f.slotKeys.includes(key) ? f.slotKeys.filter((k) => k !== key) : [...f.slotKeys, key] }
        : f
    )

  const updateProctor = (uid: number, patch: Partial<ProctorDraft>) =>
    setForm((f) => (f ? { ...f, proctors: f.proctors.map((p) => (p.uid === uid ? { ...p, ...patch } : p)) } : f))

  const removeProctor = (uid: number) =>
    setForm((f) => (f ? { ...f, proctors: f.proctors.filter((p) => p.uid !== uid) } : f))

  const addProctor = () =>
    setForm((f) => (f ? { ...f, proctors: [...f.proctors, { ...newProctor(), autoFocus: true }] } : f))

  /** Aynı düzey + gün için başka bir blok zaten var mı (yeni kayıtta birleştirme uyarısı). */
  const clash = useMemo(() => {
    if (!form) return null
    const sameAsOriginal =
      form.original && form.original.grade === form.grade && form.original.dayOfWeek === form.dayOfWeek
    if (sameAsOriginal) return null
    return blocks.find((b) => b.grade === form.grade && b.dayOfWeek === form.dayOfWeek) ?? null
  }, [form, blocks])

  /** Öğretmenin seçili saatlerde başka işi var mı? */
  const busyFor = useCallback(
    (teacherId: string): string[] => {
      if (!form || !teacherId) return []
      const picked = formSlots.filter((s) => form.slotKeys.includes(slotKey(s)))
      const out: { at: string; text: string }[] = []
      for (const it of teacherItems) {
        if (it.teacherId !== teacherId || it.dayOfWeek !== form.dayOfWeek) continue
        // Düzenlenen bloğun kendi deneme kayıtlarını sayma
        if (
          it.kind === "deneme" &&
          form.original &&
          it.dayOfWeek === form.original.dayOfWeek &&
          it.label === `${form.original.grade}. sınıf`
        )
          continue
        if (!picked.some((s) => hasTimeConflict(s.startTime, s.endTime, it.startTime, it.endTime))) continue
        const kind = it.kind === "class" ? "Ders" : it.kind === "club" ? "Kulüp" : it.kind === "study" ? "ÖÇG" : "Deneme"
        out.push({
          at: it.startTime,
          text: `${it.startTime} ${kind}: ${it.label}${it.detail && it.detail !== it.label ? ` · ${it.detail}` : ""}`,
        })
      }
      return [...new Set(out.sort((a, b) => a.at.localeCompare(b.at)).map((o) => o.text))]
    },
    [form, formSlots, teacherItems]
  )

  const save = async () => {
    if (!form) return
    const slots = formSlots
      .filter((s) => form.slotKeys.includes(slotKey(s)))
      .map((s) => ({ startTime: s.startTime, endTime: s.endTime }))
    if (slots.length === 0) {
      notify("En az bir etüt saati seçin.")
      return
    }
    const ids = form.proctors.map((p) => p.teacherId).filter(Boolean)
    if (new Set(ids).size !== ids.length) {
      notify("Aynı öğretmen iki kez eklenmiş.")
      return
    }
    if (clash && !confirm(`${clash.grade}. sınıf · ${DAY_NAMES[clash.dayOfWeek]} için zaten bir deneme var. Saatler ve öğretmenler onunla birleştirilsin mi?`)) {
      return
    }
    setSaving(true)
    try {
      const res = await fetch("/api/schedules/grade-etut-exams", {
        method: form.original ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          original: form.original ?? undefined,
          grade: form.grade,
          dayOfWeek: form.dayOfWeek,
          title: form.title.trim() || DENEME_SINAVI_SUBJECT,
          notes: form.notes.trim() || null,
          slots,
          proctors: form.proctors
            .filter((p) => p.teacherId)
            .map((p) => ({ teacherId: p.teacherId, room: p.room.trim() || null })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(data.error || "Kaydedilemedi")
        return
      }
      notify(form.original ? "Deneme güncellendi." : "Deneme eklendi.")
      setForm(null)
      await load()
      onChanged?.()
    } finally {
      setSaving(false)
    }
  }

  const removeBlock = async (b: Block) => {
    if (!confirm(`${b.grade}. sınıf · ${DAY_NAMES[b.dayOfWeek]} denemesi (${b.rows.length} etüt saati) kaldırılsın mı?`)) return
    for (const row of b.rows) {
      await fetch(`/api/schedules/grade-etut-exams/${row.id}`, { method: "DELETE" })
    }
    if (form?.original && form.original.grade === b.grade && form.original.dayOfWeek === b.dayOfWeek) setForm(null)
    await load()
    onChanged?.()
  }

  const editingKey = form?.original ? `${form.original.grade}|${form.original.dayOfWeek}` : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnEscape className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Sınıf düzeyi etüt denemesi</DialogTitle>
          <DialogDescription>
            Bir sınıf düzeyinin etüt saatlerini deneme sınavı olarak ayırın ve gözetmen öğretmenleri ile dersliklerini
            atayın. Bu saatlere o düzey için kulüp / ÖÇG atanamaz.
          </DialogDescription>
        </DialogHeader>

        {loading && !form ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Yükleniyor...
          </div>
        ) : form ? (
          <div
            ref={formRef}
            className="space-y-5"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                void save()
              }
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Tüm denemeler
              </button>
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                {form.original ? "Denemeyi düzenle" : "Yeni deneme"}
              </span>
            </div>

            <Field label="Sınıf düzeyi">
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Sınıf düzeyi">
                {GRADES.map((g) => (
                  <Chip key={g} on={form.grade === g} onClick={() => setGrade(g)} role="radio">
                    {g}. sınıf
                  </Chip>
                ))}
              </div>
            </Field>

            <Field label="Gün">
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Gün">
                {WEEKDAY_INDEXES.map((d) => (
                  <Chip key={d} on={form.dayOfWeek === d} onClick={() => setForm({ ...form, dayOfWeek: d })} role="radio">
                    {DAY_NAMES[d]}
                  </Chip>
                ))}
              </div>
            </Field>

            {clash && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="flex-1">
                  {clash.grade}. sınıf · {DAY_NAMES[clash.dayOfWeek]} için zaten bir deneme var. Kaydederseniz onunla
                  birleştirilir.
                </span>
                {!form.original && (
                  <button type="button" className="font-semibold underline" onClick={() => startEdit(clash)}>
                    Onu düzenle
                  </button>
                )}
              </p>
            )}

            <Field
              label="Etüt saatleri"
              action={
                formSlots.length > 1 ? (
                  <button
                    type="button"
                    className="text-xs font-medium text-sky-700 hover:underline"
                    onClick={() =>
                      setForm({
                        ...form,
                        slotKeys: form.slotKeys.length === formSlots.length ? [] : formSlots.map(slotKey),
                      })
                    }
                  >
                    {form.slotKeys.length === formSlots.length ? "Seçimi temizle" : "Tümünü seç"}
                  </button>
                ) : null
              }
            >
              {formSlots.length === 0 ? (
                <p className="text-sm text-amber-800">Tanımlı etüt yok. Önce Ders saatleri’nden ekleyin.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {formSlots.map((s) => {
                    const key = slotKey(s)
                    return (
                      <Chip key={key} on={form.slotKeys.includes(key)} onClick={() => toggleSlot(key)}>
                        <span className="tabular-nums">
                          {s.startTime}–{s.endTime}
                        </span>
                        <span className="ml-1 opacity-70">{s.label}</span>
                      </Chip>
                    )
                  })}
                </div>
              )}
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="deneme-title">Başlık</Label>
                <Input
                  id="deneme-title"
                  className="mt-1.5"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={DENEME_SINAVI_SUBJECT}
                />
              </div>
              <div>
                <Label htmlFor="deneme-notes">
                  Not <span className="font-normal text-gray-400">(opsiyonel)</span>
                </Label>
                <Input
                  id="deneme-notes"
                  className="mt-1.5"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Örn: TYT denemesi, optik formlar müdür yardımcısında"
                />
              </div>
            </div>

            <Field
              label="Gözetmen öğretmenler ve derslikler"
              hint="Her öğretmen için ayrı derslik yazabilirsiniz. Seçilen tüm etüt saatlerine uygulanır."
            >
              <div className="space-y-2">
                {form.proctors.map((p, i) => {
                  const busy = busyFor(p.teacherId)
                  return (
                    <div key={p.uid} className="rounded-xl border border-gray-200 bg-white p-2">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <span className="hidden w-5 shrink-0 text-center text-xs font-semibold text-gray-400 sm:block">
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <TeacherPicker
                            teachers={teachers}
                            value={p.teacherId}
                            onChange={(teacherId) => updateProctor(p.uid, { teacherId })}
                            emptyLabel="Öğretmen seçin"
                            allowClear
                            autoFocus={p.autoFocus}
                          />
                        </div>
                        <div className="relative sm:w-44">
                          <MapPin className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                          <Input
                            value={p.room}
                            onChange={(e) => updateProctor(p.uid, { room: e.target.value })}
                            placeholder="Derslik"
                            aria-label={`${i + 1}. öğretmenin dersliği`}
                            className="h-10 pl-8"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeProctor(p.uid)}
                          aria-label="Öğretmeni kaldır"
                          title="Kaldır"
                          className="self-end rounded-lg p-2 text-gray-400 hover:bg-rose-50 hover:text-rose-600 sm:self-auto"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {busy.length > 0 && (
                        <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>Bu saatlerde başka görevi var: {busy.join(" · ")}</span>
                        </p>
                      )}
                    </div>
                  )
                })}
                <Button type="button" size="sm" variant="outline" onClick={addProctor}>
                  <Plus className="h-3.5 w-3.5" />
                  Öğretmen ekle
                </Button>
              </div>
            </Field>

            <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t bg-white px-6 py-3 sm:flex-row sm:items-center">
              <p className="hidden text-[11px] text-gray-400 sm:block sm:flex-1">Ctrl/⌘ + Enter ile kaydet</p>
              <Button type="button" variant="outline" onClick={() => setForm(null)} disabled={saving}>
                Vazgeç
              </Button>
              <Button type="button" onClick={() => void save()} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {form.original ? "Değişiklikleri kaydet" : "Denemeyi ekle"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-gray-900">
                Planlanan denemeler <span className="font-normal text-gray-500">({blocks.length})</span>
              </p>
              <Button type="button" size="sm" onClick={startCreate} disabled={etutSlots.length === 0}>
                <Plus className="h-4 w-4" />
                Yeni deneme
              </Button>
            </div>

            {blocks.length === 0 ? (
              <button
                type="button"
                onClick={startCreate}
                className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-gray-300 py-10 text-sm text-gray-500 hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-700"
              >
                <CalendarClock className="h-6 w-6" />
                Henüz deneme yok — eklemek için tıklayın
              </button>
            ) : (
              <ul className="space-y-2">
                {blocks.map((b) => (
                  <li
                    key={b.key}
                    className={`rounded-xl border bg-white p-3 ${
                      editingKey === b.key ? "border-sky-400 ring-2 ring-sky-100" : "border-gray-200"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-sky-50 py-1.5 text-sky-900">
                        <span className="text-base font-bold leading-none">{b.grade}.</span>
                        <span className="mt-0.5 text-[10px] font-medium">sınıf</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-gray-900">
                          {DAY_NAMES[b.dayOfWeek]} · <span className="font-normal text-gray-600">{b.title}</span>
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {b.rows.map((r) => (
                            <span
                              key={r.id}
                              className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] tabular-nums text-gray-700"
                            >
                              {r.startTime}–{r.endTime}
                            </span>
                          ))}
                        </div>
                        {b.proctors.length > 0 ? (
                          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-700">
                            {b.proctors.map((p) => (
                              <li key={p.teacherId} className="inline-flex items-center gap-1">
                                <UserRound className="h-3 w-3 text-gray-400" />
                                {p.name}
                                {p.room ? (
                                  <span className="inline-flex items-center gap-0.5 text-gray-500">
                                    <MapPin className="h-3 w-3" />
                                    {p.room}
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEdit(b)}
                            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Gözetmen atanmadı — ata
                          </button>
                        )}
                        {b.notes ? <p className="mt-1 text-[11px] text-gray-500">{b.notes}</p> : null}
                      </div>
                      <div className="flex shrink-0">
                        <button
                          type="button"
                          title="Düzenle"
                          aria-label={`${b.grade}. sınıf ${DAY_NAMES[b.dayOfWeek]} denemesini düzenle`}
                          onClick={() => startEdit(b)}
                          className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Sil"
                          aria-label={`${b.grade}. sınıf ${DAY_NAMES[b.dayOfWeek]} denemesini sil`}
                          onClick={() => void removeBlock(b)}
                          className="rounded-lg p-2 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Field({
  label,
  hint,
  action,
  children,
}: {
  label: string
  hint?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-end justify-between gap-2">
        <div>
          <Label>{label}</Label>
          {hint ? <p className="mt-0.5 text-[11px] text-gray-500">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </div>
  )
}

function Chip({
  on,
  onClick,
  role,
  children,
}: {
  on: boolean
  onClick: () => void
  role?: "radio"
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role ? on : undefined}
      aria-pressed={role ? undefined : on}
      onClick={onClick}
      className={`h-8 rounded-lg border px-3 text-xs font-medium transition ${
        on
          ? "border-sky-600 bg-sky-600 text-white shadow-sm"
          : "border-gray-200 bg-white text-gray-700 hover:border-sky-300 hover:bg-sky-50"
      }`}
    >
      {children}
    </button>
  )
}
