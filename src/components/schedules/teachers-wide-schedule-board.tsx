"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { X } from "lucide-react"
import { EmptyState, KIND_UI, KindLegend, LoadingState } from "@/components/schedules/schedule-ui"
import {
  DAY_NAMES,
  WEEKDAY_INDEXES,
  normalizeTime,
  type LessonSlot,
} from "@/lib/schedules/lesson-slots"
import type { SlotKind } from "@/lib/schedules/day-templates"
import { hasTimeConflict } from "@/lib/schedules/time-conflict"

type TeacherCol = {
  id: string
  firstName: string
  lastName: string
  subject: string | null
  name: string
  itemCount: number
}

type WideItem = {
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

type PeriodCol = {
  key: string
  dayOfWeek: number
  dayLabel: string
  periodLabel: string
  isEtut: boolean
  starts: string[]
  ranges: Array<{ startTime: string; endTime: string }>
}

type KindFilter = "all" | "class" | "study" | "club" | "deneme"

function basePeriodLabel(label: string): string {
  return label.replace(/\s*[·\-–]\s*(Ortaokul|Lise)\s*$/i, "").trim()
}

function isEtutLabel(label: string): boolean {
  return /et[uü]t/i.test(label)
}

function periodSortKey(label: string): number {
  const ders = label.match(/(\d+)\s*\.\s*Ders/i)
  if (ders) return Number(ders[1])
  const etut = label.match(/(\d+)\s*\.\s*Et[uü]t/i)
  if (etut) return 100 + Number(etut[1])
  if (isEtutLabel(label)) return 100
  return 50
}

function buildPeriodCols(
  ortaokulSlots: Array<LessonSlot & { kind?: SlotKind }>,
  liseSlots: Array<LessonSlot & { kind?: SlotKind }>
): PeriodCol[] {
  const usable = [...ortaokulSlots, ...liseSlots].filter((s) => {
    const k = s.kind ?? "LESSON"
    return k === "LESSON" || k === "ETUT"
  })

  const rangesByLabel = new Map<string, PeriodCol["ranges"]>()
  const labelOrder: string[] = []
  const startsByLabel = new Map<string, Set<string>>()

  for (const s of usable) {
    const label = basePeriodLabel(s.label) || `${s.startTime}`
    if (!startsByLabel.has(label)) {
      labelOrder.push(label)
      startsByLabel.set(label, new Set())
    }
    startsByLabel.get(label)!.add(normalizeTime(s.startTime))
    rangesByLabel.set(label, [
      ...(rangesByLabel.get(label) ?? []),
      { startTime: normalizeTime(s.startTime), endTime: normalizeTime(s.endTime) },
    ])
  }

  labelOrder.sort((a, b) => periodSortKey(a) - periodSortKey(b))

  const cols: PeriodCol[] = []
  for (const day of WEEKDAY_INDEXES) {
    for (const periodLabel of labelOrder) {
      cols.push({
        key: `${day}|${periodLabel}`,
        dayOfWeek: day,
        dayLabel: DAY_NAMES[day],
        periodLabel,
        isEtut: isEtutLabel(periodLabel),
        starts: [...(startsByLabel.get(periodLabel) ?? [])],
        ranges: rangesByLabel.get(periodLabel) ?? [],
      })
    }
  }
  return cols
}

function renderCell(cells: WideItem[]) {
  let conflict = false
  for (let a = 0; a < cells.length; a++) {
    for (let b = a + 1; b < cells.length; b++) {
      if (
        hasTimeConflict(
          cells[a].startTime,
          cells[a].endTime,
          cells[b].startTime,
          cells[b].endTime
        )
      ) {
        conflict = true
        break
      }
    }
    if (conflict) break
  }
  const primary = cells[0]
  if (!primary) {
    return <div className="min-h-[3.25rem] rounded-md border border-dashed border-transparent" />
  }
  const kind = conflict ? ("conflict" as const) : primary.kind
  return (
    <div
      className={`w-full min-h-[3.25rem] rounded-md px-1.5 py-1 text-left ${KIND_UI[kind].cell}`}
      title={cells
        .map(
          (c) =>
            `${c.label} · ${c.detail}${c.room ? ` · ${c.room}` : ""} (${c.startTime}–${c.endTime})`
        )
        .join("\n")}
    >
      {cells.map((c) => (
        <div key={c.id} className="mb-1 last:mb-0">
          <p className="text-[11px] font-semibold leading-snug">{c.label}</p>
          <p className="text-[10px] opacity-90 leading-snug">{c.detail}</p>
          {c.room ? <p className="text-[10px] text-gray-600">{c.room}</p> : null}
        </div>
      ))}
    </div>
  )
}

export function TeachersWideScheduleBoard({
  ortaokulSlots,
  liseSlots,
  onlyScheduled = true,
  kindFilter = "all",
  search = "",
  day = "all",
  conflictsOnly = false,
  zoom = 1,
  onSelectTeacher,
}: {
  ortaokulSlots: Array<LessonSlot & { kind?: SlotKind }>
  liseSlots: Array<LessonSlot & { kind?: SlotKind }>
  onlyScheduled?: boolean
  kindFilter?: KindFilter
  search?: string
  day?: number | "all"
  conflictsOnly?: boolean
  zoom?: number
  onSelectTeacher?: (teacherId: string) => void
}) {
  /** Seçili saatte boş öğretmenleri gösterir */
  const [freeKey, setFreeKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [teachers, setTeachers] = useState<TeacherCol[]>([])
  const [items, setItems] = useState<WideItem[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/schedules/teachers-wide", { cache: "no-store" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Yüklenemedi")
      setTeachers(Array.isArray(data.teachers) ? data.teachers : [])
      setItems(Array.isArray(data.items) ? data.items : [])
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yüklenemedi")
      setTeachers([])
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const periodCols = useMemo(
    () =>
      buildPeriodCols(ortaokulSlots, liseSlots).filter((c) => day === "all" || c.dayOfWeek === day),
    [ortaokulSlots, liseSlots, day]
  )

  const periodLabels = useMemo(() => {
    const seen = new Set<string>()
    const labels: string[] = []
    for (const c of periodCols) {
      if (seen.has(c.periodLabel)) continue
      seen.add(c.periodLabel)
      labels.push(c.periodLabel)
    }
    return labels
  }, [periodCols])

  const startToPeriod = useMemo(() => {
    const map = new Map<string, string>()
    for (const col of periodCols) {
      for (const start of col.starts) {
        if (!map.has(`${col.dayOfWeek}|${start}`)) {
          map.set(`${col.dayOfWeek}|${start}`, col.periodLabel)
        }
      }
    }
    return map
  }, [periodCols])

  const filteredItems = useMemo(() => {
    if (kindFilter === "all") return items
    return items.filter((it) => it.kind === kindFilter)
  }, [items, kindFilter])

  const cellMap = useMemo(() => {
    const map = new Map<string, WideItem[]>()
    for (const it of filteredItems) {
      const start = normalizeTime(it.startTime)
      const period =
        startToPeriod.get(`${it.dayOfWeek}|${start}`) ??
        periodCols.find(
          (r) =>
            r.dayOfWeek === it.dayOfWeek &&
            r.ranges.some((x) => hasTimeConflict(x.startTime, x.endTime, it.startTime, it.endTime))
        )?.periodLabel
      if (!period) continue
      const key = `${it.teacherId}|${it.dayOfWeek}|${period}`
      const list = map.get(key) ?? []
      list.push(it)
      map.set(key, list)
    }
    return map
  }, [filteredItems, startToPeriod, periodCols])

  const conflictTeacherIds = useMemo(() => {
    const set = new Set<string>()
    for (const t of teachers) {
      const byDay = new Map<number, WideItem[]>()
      for (const it of filteredItems) {
        if (it.teacherId !== t.id) continue
        const list = byDay.get(it.dayOfWeek) ?? []
        list.push(it)
        byDay.set(it.dayOfWeek, list)
      }
      for (const list of byDay.values()) {
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            if (
              hasTimeConflict(
                list[i].startTime,
                list[i].endTime,
                list[j].startTime,
                list[j].endTime
              )
            ) {
              set.add(t.id)
            }
          }
        }
      }
    }
    return set
  }, [teachers, filteredItems])

  const freeCol = periodCols.find((c) => c.key === freeKey) ?? null

  const visibleTeachers = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr")
    return teachers
      .filter((t) => {
        if (freeCol) {
          // Müsaitlik, tür filtresinden bağımsız olarak tüm atamalara bakar
          const taken = items.some(
            (it) =>
              it.teacherId === t.id &&
              it.dayOfWeek === freeCol.dayOfWeek &&
              freeCol.ranges.some((x) =>
                hasTimeConflict(x.startTime, x.endTime, it.startTime, it.endTime)
              )
          )
          if (taken) return false
        }
        if (conflictsOnly && !conflictTeacherIds.has(t.id)) return false
        if (!freeCol && onlyScheduled && !filteredItems.some((it) => it.teacherId === t.id)) {
          return false
        }
        if (!q) return true
        const hay = `${t.firstName} ${t.lastName} ${t.subject ?? ""}`.toLocaleLowerCase("tr")
        return hay.includes(q)
      })
      .sort((a, b) =>
        `${a.lastName} ${a.firstName}`.localeCompare(
          `${b.lastName} ${b.firstName}`,
          "tr"
        )
      )
  }, [teachers, onlyScheduled, filteredItems, search, freeCol, items, conflictsOnly, conflictTeacherIds])

  if (loading) {
    return <LoadingState label="Öğretmen programları yükleniyor…" />
  }

  if (error) {
    return <p className="py-16 text-center text-rose-600">{error}</p>
  }

  if (periodCols.length === 0) {
    return (
      <p className="py-16 text-center text-amber-800 text-sm">
        Ders saatleri şablonu bulunamadı. Önce <strong>Ders saatleri</strong> tanımlayın.
      </p>
    )
  }

  const days = WEEKDAY_INDEXES.filter((d) => day === "all" || d === day)
  const visibleIds = new Set(visibleTeachers.map((t) => t.id))
  const visibleConflicts = [...conflictTeacherIds].filter((id) => visibleIds.has(id)).length
  const periodsPerDay = periodLabels.length

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-3 px-0.5 text-[11px] text-gray-600">
        <span className="font-semibold text-gray-900">{visibleTeachers.length} öğretmen</span>
        {visibleConflicts > 0 && (
          <span className="font-semibold text-rose-700">{visibleConflicts} çakışmalı</span>
        )}
        <KindLegend kinds={["class", "club", "study", "deneme", "conflict"]} />
        {freeCol ? (
          <button
            type="button"
            onClick={() => setFreeKey(null)}
            className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-emerald-100 px-3 font-semibold text-emerald-900 hover:bg-emerald-200"
          >
            {freeCol.dayLabel} {freeCol.periodLabel} saatinde boş olanlar
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <span className="text-gray-500">
            Boş öğretmenleri bulmak için saat başlığına, programı açmak için öğretmene tıklayın
          </span>
        )}
      </div>

      {visibleTeachers.length === 0 ? (
        <EmptyState title="Gösterilecek öğretmen yok" hint="Arama veya filtreleri değiştirin." />
      ) : (
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-300 bg-white shadow-sm">
        <table className="border-collapse border border-slate-300 text-left" style={{ zoom }}>
          <thead className="sticky top-0 z-20">
            <tr className="bg-slate-900 text-white">
              <th
                rowSpan={2}
                className="sticky left-0 z-30 border-b border-r-2 border-slate-700 bg-slate-950 px-3 py-2 text-[12px] font-semibold min-w-[10rem] w-[10rem] sm:min-w-[13rem] sm:w-[13rem] align-middle"
              >
                Öğretmen
              </th>
              {days.map((dayIndex, di) => (
                <th
                  key={dayIndex}
                  colSpan={periodsPerDay}
                  className={`border-b border-slate-700 px-1 py-1.5 text-center text-[12px] font-bold ${
                    di === 0 ? "" : "border-l-[3px] border-l-slate-500"
                  }`}
                >
                  {DAY_NAMES[dayIndex]}
                </th>
              ))}
            </tr>
            <tr className="bg-slate-800 text-white">
              {periodCols.map((col, i) => {
                const isDayStart = col.periodLabel === periodLabels[0]
                return (
                  <th
                    key={col.key}
                    className={`border-b border-slate-700 px-1 py-1.5 text-center text-[10px] font-semibold min-w-[6.5rem] whitespace-nowrap ${
                      isDayStart && i > 0 ? "border-l-[3px] border-l-slate-500" : "border-l border-l-slate-700/60"
                    } ${col.isEtut ? "bg-amber-950/50 text-amber-100" : ""}`}
                  >
                    <button
                      type="button"
                      aria-pressed={freeKey === col.key}
                      title={`${col.dayLabel} ${col.periodLabel}: boş öğretmenleri göster`}
                      onClick={() => setFreeKey((v) => (v === col.key ? null : col.key))}
                      className={`min-h-7 w-full rounded px-1 hover:bg-white/15 ${
                        freeKey === col.key ? "bg-emerald-500 text-white" : ""
                      }`}
                    >
                      {col.periodLabel}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visibleTeachers.map((t) => {
              const conflict = conflictTeacherIds.has(t.id)
              const fullName = `${t.firstName} ${t.lastName}`.trim()
              return (
                <tr key={t.id} className="hover:bg-slate-50/60">
                  <th
                    className={`sticky left-0 z-10 border border-slate-200 border-r-2 px-3 py-2 text-left align-middle min-w-[10rem] w-[10rem] sm:min-w-[13rem] sm:w-[13rem] ${
                      conflict
                        ? "bg-rose-100 text-rose-950"
                        : "bg-slate-50 text-slate-900"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTeacher?.(t.id)}
                      className="block text-left text-[13px] font-semibold leading-snug hover:underline"
                    >
                      {fullName}
                    </button>
                    <span className="block text-[11px] font-normal text-slate-600 mt-0.5 leading-snug">
                      {t.subject || "—"}
                    </span>
                  </th>
                  {periodCols.map((col, i) => {
                    const cells =
                      cellMap.get(`${t.id}|${col.dayOfWeek}|${col.periodLabel}`) ?? []
                    const isDayStart = col.periodLabel === periodLabels[0]
                    return (
                      <td
                        key={`${t.id}|${col.key}`}
                        className={`border border-slate-200 p-0.5 align-top ${
                          isDayStart && i > 0
                            ? "border-l-[3px] border-l-slate-400"
                            : ""
                        } ${col.isEtut ? "bg-amber-50/30" : ""}`}
                      >
                        {renderCell(cells)}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  )
}
