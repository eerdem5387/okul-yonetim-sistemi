"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, ChevronLeft, ChevronRight, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TeacherScheduleGrid, type TeacherGridSlot } from "@/components/schedules/teacher-schedule-grid"
import {
  EmptyState,
  FilterChip,
  KIND_UI,
  LoadingState,
  SearchField,
  Segmented,
  normalizeSearch,
} from "@/components/schedules/schedule-ui"
import { notify } from "@/lib/notify"
import { printTables } from "@/lib/schedules/print-tables"
import { hasTimeConflict } from "@/lib/schedules/time-conflict"

type Teacher = { id: string; firstName: string; lastName: string; subject: string | null }
type Item = {
  id: string
  teacherId: string
  kind: "class" | "study" | "club" | "deneme"
  label: string
  detail: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
}
type Status = "all" | "scheduled" | "empty" | "conflict"
type Kind = "all" | Item["kind"]

function hasConflict(items: Item[]): boolean {
  return items.some((a, i) =>
    items
      .slice(i + 1)
      .some((b) => a.dayOfWeek === b.dayOfWeek && hasTimeConflict(a.startTime, a.endTime, b.startTime, b.endTime))
  )
}

export function TeacherWorkspace({
  selectedId,
  onSelect,
  weekdaySlots,
  saturdaySlots,
}: {
  selectedId: string
  onSelect: (id: string) => void
  weekdaySlots: TeacherGridSlot[]
  saturdaySlots: TeacherGridSlot[]
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<Status>("all")
  const [kind, setKind] = useState<Kind>("all")
  const printRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/schedules/teachers-wide", { cache: "no-store" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Öğretmen programları yüklenemedi")
      setTeachers(Array.isArray(data.teachers) ? data.teachers : [])
      setItems(Array.isArray(data.items) ? data.items : [])
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yüklenemedi")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const rows = useMemo(() => {
    const byTeacher = new Map<string, Item[]>()
    for (const it of items) {
      const list = byTeacher.get(it.teacherId) ?? []
      list.push(it)
      byTeacher.set(it.teacherId, list)
    }
    return teachers
      .map((t) => {
        const own = byTeacher.get(t.id) ?? []
        return { ...t, name: `${t.firstName} ${t.lastName}`.trim(), items: own, conflict: hasConflict(own) }
      })
      .sort((a, b) => a.name.localeCompare(b.name, "tr"))
  }, [teachers, items])

  const counts = useMemo(
    () => ({
      scheduled: rows.filter((r) => r.items.length > 0).length,
      empty: rows.filter((r) => r.items.length === 0).length,
      conflict: rows.filter((r) => r.conflict).length,
    }),
    [rows]
  )

  const visible = useMemo(() => {
    const q = normalizeSearch(search)
    return rows.filter((r) => {
      if (status === "scheduled" && r.items.length === 0) return false
      if (status === "empty" && r.items.length > 0) return false
      if (status === "conflict" && !r.conflict) return false
      return !q || `${r.name} ${r.subject ?? ""}`.toLocaleLowerCase("tr-TR").includes(q)
    })
  }, [rows, search, status])

  const selected = rows.find((r) => r.id === selectedId) ?? null
  const index = visible.findIndex((r) => r.id === selectedId)
  const step = (delta: number) => {
    const next = visible[index + delta]
    if (next) onSelect(next.id)
  }

  const gridItems = useMemo(
    () =>
      (selected?.items ?? [])
        .filter((it) => kind === "all" || it.kind === kind)
        .map((it) => ({
          id: it.id,
          subjectName: it.kind === "class" ? it.detail : it.label,
          className: it.kind === "class" ? it.label : it.detail === it.label ? "" : it.detail,
          dayOfWeek: it.dayOfWeek,
          startTime: it.startTime,
          endTime: it.endTime,
          room: it.room,
          kind: it.kind,
        })),
    [selected, kind]
  )

  if (loading) return <LoadingState label="Öğretmen programları yükleniyor…" />
  if (error) {
    return (
      <EmptyState
        title={error}
        action={
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Yeniden dene
          </Button>
        }
      />
    )
  }

  const countOf = (k: Item["kind"]) => selected?.items.filter((it) => it.kind === k).length ?? 0

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <section
        aria-label="Öğretmen listesi"
        className="flex h-fit flex-col gap-3 rounded-2xl bg-white p-3 shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]"
      >
        <SearchField value={search} onChange={setSearch} placeholder="Öğretmen veya branş ara" />
        <div className="flex flex-wrap gap-1.5">
          <FilterChip active={status === "all"} onClick={() => setStatus("all")}>
            Tümü {rows.length}
          </FilterChip>
          <FilterChip active={status === "scheduled"} onClick={() => setStatus("scheduled")}>
            Programlı {counts.scheduled}
          </FilterChip>
          <FilterChip active={status === "empty"} onClick={() => setStatus("empty")}>
            Boş {counts.empty}
          </FilterChip>
          {counts.conflict > 0 && (
            <FilterChip active={status === "conflict"} onClick={() => setStatus("conflict")}>
              <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
              Çakışan {counts.conflict}
            </FilterChip>
          )}
        </div>
        <div className={`min-h-0 space-y-0.5 overflow-y-auto ${selected ? "max-h-44" : "max-h-80"} lg:max-h-none lg:flex-1`}>
          {visible.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">Öğretmen bulunamadı</p>
          ) : (
            visible.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-current={t.id === selectedId || undefined}
                onClick={() => onSelect(t.id)}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition ${
                  t.id === selectedId ? "bg-indigo-50 ring-1 ring-inset ring-indigo-200" : "hover:bg-gray-50"
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-gray-900">{t.name}</span>
                  <span className="block truncate text-xs text-gray-500">{t.subject || "Branş yok"}</span>
                </span>
                {t.conflict && <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-label="Çakışma var" />}
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    t.items.length ? "bg-gray-100 text-gray-700" : "bg-amber-50 text-amber-700"
                  }`}
                  title="Haftalık saat"
                >
                  {t.items.length}
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      <section aria-label="Öğretmen programı" className="min-w-0 rounded-2xl bg-white p-3 shadow-sm sm:p-4">
        {!selected ? (
          <EmptyState
            title="Bir öğretmen seçin"
            hint="Haftalık ders, ÖÇG ve kulüp programı burada görünür. Listedeki sayı haftalık saati gösterir."
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold text-gray-900">{selected.name}</h2>
                <p className="text-xs text-gray-500">
                  {selected.subject || "Branş yok"} · haftalık {selected.items.length} saat
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="outline" className="px-2.5" disabled={index <= 0} onClick={() => step(-1)} aria-label="Önceki öğretmen">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="px-2.5"
                  disabled={index < 0 || index >= visible.length - 1}
                  onClick={() => step(1)}
                  aria-label="Sonraki öğretmen"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!printTables(printRef.current, `${selected.name} — Haftalık program`)) notify("Yazdırılacak tablo yok")
                  }}
                >
                  <Printer className="h-4 w-4" />
                  Yazdır
                </Button>
              </div>
            </div>

            <Segmented<Kind>
              label="Etkinlik türü"
              value={kind}
              onChange={setKind}
              options={[
                { id: "all", label: "Tümü", count: selected.items.length },
                ...(["class", "study", "club", "deneme"] as const)
                  .filter((k) => k !== "deneme" || countOf(k) > 0)
                  .map((k) => ({
                    id: k,
                    label: KIND_UI[k].label,
                    count: countOf(k),
                  })),
              ]}
            />

            {selected.conflict && (
              <p className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Bu öğretmenin aynı saate denk gelen atamaları var; tabloda kırmızı görünür.
              </p>
            )}

            <div ref={printRef}>
              <TeacherScheduleGrid
                items={gridItems}
                weekdaySlots={weekdaySlots}
                saturdaySlots={saturdaySlots}
                showAllPeriods
              />
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
