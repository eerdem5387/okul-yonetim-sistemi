"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight, Clock, Loader2, MapPin, RefreshCw, User } from "lucide-react"
import { cn } from "@/lib/utils"

export type EtutHistoryKind = "STUDY_GROUP" | "CLUB" | "EXAM"

export type EtutHistoryEntry = {
  id: string
  date: string
  dayOfWeek: number
  startTime: string
  endTime: string
  kind: EtutHistoryKind
  title: string
  subtitle: string | null
  topic: string | null
  teacherName: string | null
  room: string | null
  attendance: string | null
  attendanceNote: string | null
}

export type EtutHistoryResponse = {
  weekStart: string
  weekEnd: string
  today: string
  currentWeekStart: string
  weeks: { weekStart: string; count: number }[]
  entries: EtutHistoryEntry[]
}

const KIND_LABEL: Record<EtutHistoryKind, string> = { STUDY_GROUP: "ÖÇG", CLUB: "Kulüp", EXAM: "Deneme" }
const KIND_TONE: Record<EtutHistoryKind, string> = {
  STUDY_GROUP: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  CLUB: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  EXAM: "bg-amber-50 text-amber-800 ring-amber-200",
}
const ATTENDANCE: Record<string, { label: string; tone: string }> = {
  PRESENT: { label: "Katıldı", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  ABSENT: { label: "Gelmedi", tone: "bg-rose-50 text-rose-700 ring-rose-200" },
  LATE: { label: "Geç kaldı", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  EXCUSED: { label: "İzinli", tone: "bg-sky-50 text-sky-700 ring-sky-200" },
}

const DAY_FMT = new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
const SHORT_FMT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" })
const YEAR_FMT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })

const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`)
function addDays(iso: string, days: number) {
  const d = asDate(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const shiftWeek = (iso: string, weeks: number) => addDays(iso, weeks * 7)
export function weekRangeLabel(start: string, end: string) {
  return `${SHORT_FMT.format(asDate(start))} – ${YEAR_FMT.format(asDate(end))}`
}

type Filter = "ALL" | EtutHistoryKind

/** Etüt geçmişinin canlı kaydedilmeye başladığı hafta; öncesi yoklamadan aktarıldı (konusuz). */
const LIVE_SINCE = "2026-12-14"

/**
 * Öğrencinin geçmiş etüt kayıtları: her etüt saati bittiğinde o saatteki grup, öğretmen ve konu kaydedilir.
 * Personel öğrenci dosyasında ve veli panelinde aynı bileşen kullanılır.
 */
export function StudentEtutHistoryPanel({ studentId, compactHeader = false }: { studentId: string; compactHeader?: boolean }) {
  const [week, setWeek] = useState<string | null>(null)
  const [data, setData] = useState<EtutHistoryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [filter, setFilter] = useState<Filter>("ALL")

  const load = useCallback(async () => {
    if (!studentId) return
    setLoading(true)
    setError("")
    try {
      const qs = week ? `?week=${week}` : ""
      const res = await fetch(`/api/students/${studentId}/etut-history${qs}`, { cache: "no-store" })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || "Etüt geçmişi alınamadı")
      setData(body as EtutHistoryResponse)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Etüt geçmişi alınamadı")
    } finally {
      setLoading(false)
    }
  }, [studentId, week])

  useEffect(() => {
    void load()
  }, [load])

  const visible = useMemo(
    () => (data?.entries ?? []).filter((e) => filter === "ALL" || e.kind === filter),
    [data, filter]
  )
  const byDay = useMemo(() => {
    const m = new Map<string, EtutHistoryEntry[]>()
    for (const e of visible) {
      const list = m.get(e.date)
      if (list) list.push(e)
      else m.set(e.date, [e])
    }
    // Gün içinde saat sırasıyla
    for (const list of m.values()) list.sort((a, b) => a.startTime.localeCompare(b.startTime))
    return [...m.entries()]
  }, [visible])
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { ALL: 0, STUDY_GROUP: 0, CLUB: 0, EXAM: 0 }
    for (const e of data?.entries ?? []) {
      c.ALL++
      c[e.kind]++
    }
    return c
  }, [data])

  const isCurrent = data ? data.weekStart === data.currentWeekStart : true
  const weekOptions = useMemo(() => {
    if (!data) return []
    const set = new Map(data.weeks.map((w) => [w.weekStart, w.count]))
    if (!set.has(data.currentWeekStart)) set.set(data.currentWeekStart, 0)
    if (!set.has(data.weekStart)) set.set(data.weekStart, 0)
    return [...set.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [data])

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {!compactHeader && <h3 className="text-[15px] font-semibold text-slate-900">Etüt geçmişi</h3>}
          <p className="mt-0.5 text-xs text-slate-500">
            Her etüt saati bittiğinde öğrencinin o saatteki grubu, öğretmeni ve işlenen konu kaydedilir. Sonradan
            yapılan program değişiklikleri geçmiş kayıtları etkilemez.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
          aria-label="Yenile"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Yenile
        </button>
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-xl border border-slate-200">
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-l-xl text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            onClick={() => data && setWeek(shiftWeek(data.weekStart, -1))}
            disabled={!data}
            aria-label="Önceki hafta"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <select
            className="h-10 min-w-0 border-x border-slate-200 bg-white px-2 text-sm font-medium text-slate-800 focus:outline-none"
            value={data?.weekStart ?? ""}
            onChange={(e) => setWeek(e.target.value)}
            aria-label="Hafta seç"
          >
            {weekOptions.map(([start, count]) => (
              <option key={start} value={start}>
                {weekRangeLabel(start, addDays(start, 6))}
                {data && start === data.currentWeekStart ? " · bu hafta" : ""}
                {count ? ` (${count})` : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-r-xl text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            onClick={() => data && setWeek(shiftWeek(data.weekStart, 1))}
            disabled={!data || isCurrent}
            aria-label="Sonraki hafta"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        {!isCurrent && (
          <button
            type="button"
            onClick={() => setWeek(null)}
            className="h-10 rounded-xl px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
          >
            Bu haftaya dön
          </button>
        )}
        <div className="ml-auto flex flex-wrap gap-1.5" role="group" aria-label="Etüt türü">
          {(["ALL", "STUDY_GROUP", "CLUB", "EXAM"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={filter === k}
              onClick={() => setFilter(k)}
              className={cn(
                "h-9 rounded-full border px-3 text-xs font-medium transition-colors",
                filter === k
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              )}
            >
              {k === "ALL" ? "Tümü" : KIND_LABEL[k]} {counts[k] ? <span className="opacity-70">{counts[k]}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {data && data.weekStart < LIVE_SINCE && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          14 Aralık 2026 öncesi kayıtlar yoklamalardan aktarılmıştır; o haftalar için konu ve derslik bilgisi yoktur.
        </p>
      )}

      <div className="mt-4">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Yükleniyor…
          </div>
        ) : error ? (
          <p className="py-10 text-center text-sm text-rose-600">{error}</p>
        ) : byDay.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              {counts.ALL > 0 ? "Bu türde kayıt yok" : isCurrent ? "Bu hafta henüz biten etüt yok" : "Bu hafta etüt kaydı yok"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Etüt saati tamamlandığında kayıt burada otomatik görünür.
            </p>
          </div>
        ) : (
          <ol className={cn("space-y-5", loading && "opacity-60")}>
            {byDay.map(([date, list]) => (
              <li key={date}>
                <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {DAY_FMT.format(asDate(date))}
                  {data && date === data.today && (
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-indigo-700">
                      Bugün
                    </span>
                  )}
                </h4>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
                  {list.map((e) => (
                    <EntryRow key={e.id} e={e} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}

function EntryRow({ e }: { e: EtutHistoryEntry }) {
  const att = e.attendance ? ATTENDANCE[e.attendance] : null
  const headline = e.topic || (e.kind === "STUDY_GROUP" ? "Konu bilgisi yok" : e.title)
  return (
    <li className="flex gap-3 px-3 py-3 sm:gap-4 sm:px-4">
      <div className="w-[68px] shrink-0 pt-0.5 text-xs tabular-nums text-slate-500 sm:w-20">
        <div className="flex items-center gap-1 font-medium text-slate-700">
          <Clock className="h-3 w-3" /> {e.startTime}
        </div>
        <div className="pl-4">{e.endTime}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", KIND_TONE[e.kind])}>
            {KIND_LABEL[e.kind]}
          </span>
          {(e.topic || e.kind === "STUDY_GROUP") && (
            <span className="text-xs font-medium text-slate-500">
              {e.title}
              {e.subtitle ? ` · ${e.subtitle}` : ""}
            </span>
          )}
          {!e.topic && e.kind !== "STUDY_GROUP" && e.subtitle && (
            <span className="text-xs font-medium text-slate-500">{e.subtitle}</span>
          )}
        </div>
        <p className={cn("mt-1 text-sm font-semibold", e.topic || e.kind !== "STUDY_GROUP" ? "text-slate-900" : "italic text-slate-400")}>
          {headline}
        </p>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
          {e.teacherName && (
            <span className="flex items-center gap-1">
              <User className="h-3 w-3" /> {e.teacherName}
            </span>
          )}
          {e.room && (
            <span className="flex items-center gap-1">
              <MapPin className="h-3 w-3" /> {e.room}
            </span>
          )}
        </div>
      </div>
      {att && (
        <span
          className={cn("h-fit shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", att.tone)}
          title={e.attendanceNote ?? undefined}
        >
          {att.label}
        </span>
      )}
    </li>
  )
}
