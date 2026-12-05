"use client"

import { useMemo } from "react"
import { KIND_UI, KindLegend } from "@/components/schedules/schedule-ui"
import { hasTimeConflict } from "@/lib/schedules/time-conflict"
import {
  DAY_NAMES,
  DEFAULT_LESSON_SLOTS,
  DEFAULT_SATURDAY_SLOTS,
  normalizeTime,
  SATURDAY_INDEX,
  WEEKDAY_INDEXES,
  type LessonSlot,
} from "@/lib/schedules/lesson-slots"

export type TeacherScheduleItem = {
  id: string
  subjectName: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room?: string | null
  className: string
  /** class = ders, study = ÖÇG, club = kulüp etüdü */
  kind?: "class" | "study" | "club" | "deneme"
  /** Ek satır (ör. "18 öğrenci") */
  extra?: string
  /** Hücre köşesindeki rozet (ör. sınıf düzeyi "7. sınıf") */
  badge?: string
}

export type TeacherGridSlot = LessonSlot & {
  kind?: "LESSON" | "BREAK" | "ETUT"
  band?: "ortaokul" | "lise"
}

type PeriodRow = {
  key: string
  label: string
  /** Bu döneme ait tüm şablon başlangıç saatleri (ortaokul + lise) */
  startTimes: string[]
  sortTime: string
  isEtut: boolean
}

function basePeriodLabel(label: string): string {
  return label.replace(/\s*[·\-–]\s*(Ortaokul|Lise)\s*$/i, "").trim()
}

function periodSortKey(label: string): number {
  const ders = label.match(/(\d+)\s*\.\s*Ders/i)
  if (ders) return Number(ders[1])
  const etut = label.match(/(\d+)\s*\.\s*Et[uü]t/i)
  if (etut) return 100 + Number(etut[1])
  if (/et[uü]t/i.test(label)) return 100
  return 50
}

function isEtutLabel(label: string): boolean {
  return /et[uü]t/i.test(label)
}

/**
 * Ortaokul/lise şablonlarını dönem adına (1. Ders, 1. Etüt…) göre birleştirir.
 * Aynı dönem tek satır olur; hücrede dersin gerçek saati gösterilir.
 * Etüt satırları her zaman gösterilir (boş = o saatte serbest).
 */
function buildPeriodRows(
  weekdaySlots: TeacherGridSlot[],
  saturdaySlots: TeacherGridSlot[],
  items: TeacherScheduleItem[],
  includeSaturday: boolean,
  showAllPeriods: boolean
): { rows: PeriodRow[]; startToPeriod: Map<string, string> } {
  const source = [
    ...weekdaySlots.filter((s) => {
      const k = s.kind ?? "LESSON"
      return k === "LESSON" || k === "ETUT"
    }),
    ...(includeSaturday
      ? saturdaySlots.filter((s) => {
          const k = s.kind ?? "LESSON"
          return k === "LESSON" || k === "ETUT"
        })
      : []),
  ]

  /** normalizeTime(start) → dönem etiketi */
  const startToPeriod = new Map<string, string>()
  /** dönem etiketi → start times */
  const periodStarts = new Map<string, Set<string>>()

  for (const s of source) {
    const label = basePeriodLabel(s.label) || `${s.startTime}–${s.endTime}`
    const start = normalizeTime(s.startTime)
    startToPeriod.set(start, label)
    const set = periodStarts.get(label) ?? new Set<string>()
    set.add(start)
    periodStarts.set(label, set)
  }

  // Şablonda olmayan saatler: kendi etiketiyle dönem
  for (const item of items) {
    if (!includeSaturday && item.dayOfWeek === SATURDAY_INDEX) continue
    if (item.dayOfWeek < 1 || item.dayOfWeek > 6) continue
    const start = normalizeTime(item.startTime)
    if (startToPeriod.has(start)) continue
    const label = `${normalizeTime(item.startTime)}–${normalizeTime(item.endTime)}`
    startToPeriod.set(start, label)
    const set = periodStarts.get(label) ?? new Set<string>()
    set.add(start)
    periodStarts.set(label, set)
  }

  const usedPeriodKeys = new Set<string>()
  for (const item of items) {
    if (!includeSaturday && item.dayOfWeek === SATURDAY_INDEX) continue
    if (item.dayOfWeek < 1 || item.dayOfWeek > 6) continue
    const key = startToPeriod.get(normalizeTime(item.startTime))
    if (key) usedPeriodKeys.add(key)
  }
  // Etüt satırlarını her zaman göster (boş hücre = öğretmen o saatte serbest)
  for (const label of periodStarts.keys()) {
    if (showAllPeriods || isEtutLabel(label)) usedPeriodKeys.add(label)
  }

  const rows: PeriodRow[] = [...usedPeriodKeys].map((label) => {
    const starts = [...(periodStarts.get(label) ?? [])].sort()
    return {
      key: label,
      label,
      startTimes: starts,
      sortTime: starts[0] ?? "99:99",
      isEtut: isEtutLabel(label),
    }
  })

  rows.sort((a, b) => {
    const na = periodSortKey(a.label)
    const nb = periodSortKey(b.label)
    if (na !== nb) return na - nb
    return a.sortTime.localeCompare(b.sortTime)
  })

  return { rows, startToPeriod }
}

export function TeacherScheduleGrid({
  items,
  weekdaySlots,
  saturdaySlots,
  title,
  showAllPeriods = false,
  periods = "all",
  onSelectItem,
}: {
  items: TeacherScheduleItem[]
  weekdaySlots?: TeacherGridSlot[]
  saturdaySlots?: TeacherGridSlot[]
  title?: string
  /** Boş ders saatlerini de göster (öğretmenin boşlukları görünsün) */
  showAllPeriods?: boolean
  /** Yalnızca ders ya da yalnızca etüt satırlarını göster */
  periods?: "all" | "lesson" | "etut"
  /** Verilirse hücreler tıklanabilir olur */
  onSelectItem?: (item: TeacherScheduleItem) => void
}) {
  const hasSaturday = items.some((i) => i.dayOfWeek === SATURDAY_INDEX)
  const dayIndexes = useMemo(
    () =>
      hasSaturday
        ? ([...WEEKDAY_INDEXES, SATURDAY_INDEX] as number[])
        : ([...WEEKDAY_INDEXES] as number[]),
    [hasSaturday]
  )

  const { rows: allRows, startToPeriod } = useMemo(
    () =>
      buildPeriodRows(
        weekdaySlots && weekdaySlots.length > 0
          ? weekdaySlots
          : [...DEFAULT_LESSON_SLOTS],
        saturdaySlots && saturdaySlots.length > 0
          ? saturdaySlots
          : [...DEFAULT_SATURDAY_SLOTS],
        items,
        hasSaturday,
        showAllPeriods
      ),
    [weekdaySlots, saturdaySlots, items, hasSaturday, showAllPeriods]
  )
  const rows = useMemo(
    () =>
      periods === "all"
        ? allRows
        : allRows.filter((r) => (periods === "etut" ? r.isEtut : !r.isEtut) || r.label.includes("–")),
    [allRows, periods]
  )

  const byCell = useMemo(() => {
    const map = new Map<string, TeacherScheduleItem[]>()
    const push = (key: string, item: TeacherScheduleItem) => {
      const list = map.get(key) ?? []
      if (!list.includes(item)) list.push(item)
      map.set(key, list)
    }
    for (const item of items) {
      if (!dayIndexes.includes(item.dayOfWeek)) continue
      const period = startToPeriod.get(normalizeTime(item.startTime))
      if (!period) continue
      push(`${item.dayOfWeek}|${period}`, item)
      // Birden çok saate yayılan etkinlik (ör. 16:10–17:20 kulüp) kapsadığı sonraki satırlarda da görünsün
      const start = normalizeTime(item.startTime)
      const end = normalizeTime(item.endTime)
      for (const row of rows) {
        if (row.key === period) continue
        if (row.startTimes.some((t) => t > start && t < end)) push(`${item.dayOfWeek}|${row.key}`, item)
      }
    }
    return map
  }, [items, dayIndexes, startToPeriod, rows])

  const unmatched = useMemo(() => {
    return items.filter(
      (i) =>
        dayIndexes.includes(i.dayOfWeek) &&
        !startToPeriod.has(normalizeTime(i.startTime))
    )
  }, [items, dayIndexes, startToPeriod])

  if (items.length === 0 && rows.every((r) => !r.isEtut)) {
    return (
      <p className="text-sm text-gray-500 text-center py-10">
        Bu öğretmene atanmış ders / etüt yok.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {title && (
        <p className="text-sm text-gray-600">
          <span className="font-semibold text-gray-900">{title}</span> haftalık ders programı
          {hasSaturday ? " (cumartesi dahil)" : ""}
        </p>
      )}

      <KindLegend
        kinds={
          periods === "lesson"
            ? ["class", "conflict"]
            : periods === "etut"
              ? ["study", "club", "deneme", "conflict"]
              : ["class", "study", "club", "deneme", "conflict"]
        }
      />

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full table-fixed border-collapse min-w-[720px]">
          <thead>
            <tr className="bg-gray-50">
              <th className="border-b border-r border-gray-200 p-2 text-xs font-semibold text-gray-700 w-28">
                Saat
              </th>
              {dayIndexes.map((day) => (
                <th
                  key={day}
                  className={`border-b border-gray-200 p-2 text-xs font-semibold ${
                    day === SATURDAY_INDEX ? "text-violet-800 bg-violet-50/60" : "text-gray-700"
                  }`}
                >
                  {DAY_NAMES[day]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className={row.isEtut ? "bg-amber-50/30" : undefined}>
                <td
                  className={`border-b border-r border-gray-200 p-2 text-xs font-medium ${
                    row.isEtut
                      ? "bg-amber-50/80 text-amber-900"
                      : "bg-gray-50/80 text-gray-700"
                  }`}
                >
                  <div>{row.label}</div>
                  {row.startTimes.length > 0 && row.label !== row.startTimes[0] && (
                    <div className="text-[10px] font-normal opacity-70">{row.startTimes.join(" / ")}</div>
                  )}
                </td>
                {dayIndexes.map((day) => {
                  const cellItems = byCell.get(`${day}|${row.key}`) ?? []
                  return (
                    <td
                      key={`${day}-${row.key}`}
                      className="border-b border-l border-gray-100 p-1 align-top"
                    >
                      {cellItems.length === 0 ? (
                        <div className="h-10" />
                      ) : (
                        <div className="space-y-1">
                          {cellItems.map((item) => {
                            const conflict = items.some(
                              (o) =>
                                o.id !== item.id &&
                                o.dayOfWeek === item.dayOfWeek &&
                                hasTimeConflict(o.startTime, o.endTime, item.startTime, item.endTime)
                            )
                            const kind = item.kind ?? "class"
                            const Tag = onSelectItem ? "button" : "div"
                            return (
                              <Tag
                                key={item.id}
                                {...(onSelectItem
                                  ? { type: "button" as const, onClick: () => onSelectItem(item) }
                                  : {})}
                                className={`block w-full rounded-md px-2 py-1.5 text-left ${KIND_UI[conflict ? "conflict" : kind].cell} ${
                                  onSelectItem
                                    ? "cursor-pointer transition hover:brightness-95 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                    : ""
                                }`}
                              >
                                {item.badge ? (
                                  <div className="flex items-start justify-between gap-1">
                                    <p className="min-w-0 text-xs font-semibold leading-tight">{item.subjectName}</p>
                                    <span className="shrink-0 rounded bg-white/80 px-1 py-px text-[10px] font-semibold leading-tight ring-1 ring-inset ring-black/10">
                                      {item.badge}
                                    </span>
                                  </div>
                                ) : (
                                  <p className="text-xs font-semibold leading-tight">{item.subjectName}</p>
                                )}
                                <p className="mt-0.5 text-[11px] leading-tight opacity-90">
                                  {[item.className, kind === "class" ? "" : KIND_UI[kind].label]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                                <p className="text-[11px] leading-tight opacity-75">
                                  {normalizeTime(item.startTime)}–{normalizeTime(item.endTime)}
                                  {item.room ? ` · ${item.room}` : ""}
                                </p>
                                {item.extra && (
                                  <p className="text-[11px] leading-tight opacity-75">{item.extra}</p>
                                )}
                              </Tag>
                            )
                          })}
                        </div>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {unmatched.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Şablon dışı saatler:{" "}
          {unmatched
            .map(
              (i) =>
                `${DAY_NAMES[i.dayOfWeek]} ${i.startTime}–${i.endTime} ${i.subjectName} (${i.className})`
            )
            .join(" · ")}
        </div>
      )}
    </div>
  )
}
