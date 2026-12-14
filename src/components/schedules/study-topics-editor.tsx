"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react"
import { AlertCircle, Check, History, Loader2, RotateCcw, Save } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { EmptyState, FilterChip, LoadingState, SearchField, normalizeSearch } from "@/components/schedules/schedule-ui"
import { formatClubGradeLevels } from "@/lib/club-grade-levels"
import { DAY_NAMES } from "@/lib/schedules/lesson-slots"

type Row = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
  topic: string
  teacher: { id: string; firstName: string; lastName: string; subject?: string | null }
  group: { id: string; name: string; gradeLevels: number[]; studentCount: number }
  /** Etüt geçmişine en son yazılan (işlenmiş) konu */
  last: { topic: string | null; room: string | null; date: string } | null
}

type Draft = { topic: string; room: string }

const GRADE_LEVELS = [5, 6, 7, 8, 9, 10, 11, 12]
const SHORT_DATE = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" })
const teacherName = (t: Row["teacher"]) => `${t.firstName} ${t.lastName}`
const hhmm = (t: string) => t.slice(0, 5)

/** Konu en son işlenenle aynı: etüt yapıldı ama bir sonraki konu henüz girilmedi. */
function isStale(row: Row, topic: string) {
  return !!row.last?.topic && row.last.topic.trim() === topic.trim()
}

/**
 * ÖÇG konu girişi: tüm atamalar tek tabloda; konu ve derslik satır içinde düzenlenir, tek tuşla kaydedilir.
 * Klavye: Enter / ↓ sonraki satır, ↑ önceki satır, Ctrl/⌘+S kaydet. Excel'den çok satırlı yapıştırma
 * alttaki satırlara dağıtılır.
 */
export function StudyTopicsEditor({
  onSaved,
  onDirtyChange,
}: {
  onSaved?: () => void
  onDirtyChange?: (dirty: boolean) => void
}) {
  const [rows, setRows] = useState<Row[]>([])
  const [suggestions, setSuggestions] = useState<Record<string, string[]>>({})
  const [rooms, setRooms] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [justSaved, setJustSaved] = useState<Set<string>>(new Set())

  const [day, setDay] = useState<number | "all">("all")
  const [teacherId, setTeacherId] = useState("all")
  const [level, setLevel] = useState<number | "all">("all")
  const [search, setSearch] = useState("")
  const [staleOnly, setStaleOnly] = useState(false)

  const topicRefs = useRef(new Map<string, HTMLInputElement>())

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/study-groups/topics", { cache: "no-store" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "ÖÇG konuları alınamadı")
      setRows(Array.isArray(data.rows) ? data.rows : [])
      setSuggestions(data.suggestions ?? {})
      setRooms(Array.isArray(data.rooms) ? data.rooms : [])
    } catch (e) {
      setError(e instanceof Error ? e.message : "ÖÇG konuları alınamadı")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // İlk açılışta bugünün gününü seç (hafta sonu ise tümü)
  const initDay = useRef(false)
  useEffect(() => {
    if (initDay.current || rows.length === 0) return
    initDay.current = true
    const js = new Date().getDay()
    const today = js === 0 ? 7 : js
    if (rows.some((r) => r.dayOfWeek === today)) setDay(today)
  }, [rows])

  const valueOf = useCallback(
    (r: Row): Draft => drafts[r.id] ?? { topic: r.topic, room: r.room ?? "" },
    [drafts]
  )

  const changed = useMemo(() => {
    const out: { id: string; topic?: string; room?: string }[] = []
    for (const r of rows) {
      const d = drafts[r.id]
      if (!d) continue
      const u: { id: string; topic?: string; room?: string } = { id: r.id }
      if (d.topic.trim() !== r.topic.trim()) u.topic = d.topic
      if (d.room.trim() !== (r.room ?? "").trim()) u.room = d.room
      if (u.topic !== undefined || u.room !== undefined) out.push(u)
    }
    return out
  }, [rows, drafts])
  const changedIds = useMemo(() => new Set(changed.map((c) => c.id)), [changed])
  const emptyTopicIds = useMemo(
    () => new Set(changed.filter((c) => c.topic !== undefined && !c.topic.trim()).map((c) => c.id)),
    [changed]
  )
  const dirty = changed.length > 0

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", h)
    return () => window.removeEventListener("beforeunload", h)
  }, [dirty])

  const teachers = useMemo(() => {
    const m = new Map<string, Row["teacher"]>()
    for (const r of rows) m.set(r.teacher.id, r.teacher)
    return [...m.values()].sort((a, b) => teacherName(a).localeCompare(teacherName(b), "tr"))
  }, [rows])

  const dayCounts = useMemo(() => {
    const m = new Map<number, number>()
    for (const r of rows) m.set(r.dayOfWeek, (m.get(r.dayOfWeek) ?? 0) + 1)
    return m
  }, [rows])

  // Gün dışındaki filtreler (gün çiplerindeki "güncellenmemiş" sayısı için de kullanılır)
  const baseFiltered = useMemo(() => {
    const q = normalizeSearch(search.trim())
    return rows.filter((r) => {
      if (teacherId !== "all" && r.teacher.id !== teacherId) return false
      if (level !== "all" && r.group.gradeLevels.length > 0 && !r.group.gradeLevels.includes(level)) return false
      if (q) {
        const hay = normalizeSearch(
          [r.group.name, teacherName(r.teacher), r.teacher.subject ?? "", valueOf(r).topic, valueOf(r).room].join(" ")
        )
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [rows, teacherId, level, search, valueOf])

  const staleCount = useMemo(
    () => baseFiltered.filter((r) => (day === "all" || r.dayOfWeek === day) && isStale(r, valueOf(r).topic)).length,
    [baseFiltered, day, valueOf]
  )

  const visible = useMemo(
    () =>
      baseFiltered
        .filter((r) => day === "all" || r.dayOfWeek === day)
        .filter((r) => !staleOnly || isStale(r, valueOf(r).topic) || changedIds.has(r.id))
        .sort(
          (a, b) =>
            a.dayOfWeek - b.dayOfWeek ||
            a.startTime.localeCompare(b.startTime) ||
            a.group.name.localeCompare(b.group.name, "tr", { numeric: true })
        ),
    [baseFiltered, day, staleOnly, valueOf, changedIds]
  )

  const setDraft = (r: Row, patch: Partial<Draft>) => {
    setJustSaved((s) => (s.has(r.id) ? new Set([...s].filter((x) => x !== r.id)) : s))
    setDrafts((prev) => ({ ...prev, [r.id]: { ...valueOf(r), ...patch } }))
  }

  const focusRow = (index: number) => {
    const target = visible[index]
    if (!target) return
    const el = topicRefs.current.get(target.id)
    if (el) {
      el.focus()
      el.select()
    }
  }

  const save = useCallback(async () => {
    if (!dirty || saving) return
    if (emptyTopicIds.size > 0) {
      notify("Konu boş bırakılamaz. Kırmızı işaretli satırlara konu yazın.")
      return
    }
    setSaving(true)
    try {
      const res = await fetch("/api/study-groups/topics", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates: changed }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Konular kaydedilemedi")
      const ids = new Set(changed.map((c) => c.id))
      setRows((prev) =>
        prev.map((r) => {
          const c = changed.find((x) => x.id === r.id)
          if (!c) return r
          return {
            ...r,
            topic: c.topic !== undefined ? c.topic.trim() : r.topic,
            room: c.room !== undefined ? c.room.trim() || null : r.room,
          }
        })
      )
      setDrafts({})
      setJustSaved(ids)
      notify(`${ids.size} ÖÇG güncellendi`)
      onSaved?.()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Konular kaydedilemedi")
    } finally {
      setSaving(false)
    }
  }, [dirty, saving, emptyTopicIds, changed, onSaved])

  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [save])

  const onTopicKey = (e: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === "Enter" || (e.key === "ArrowDown" && !e.altKey)) {
      e.preventDefault()
      focusRow(index + 1)
    } else if (e.key === "ArrowUp" && !e.altKey) {
      e.preventDefault()
      focusRow(index - 1)
    } else if (e.key === "Escape") {
      const r = visible[index]
      if (r && drafts[r.id]) {
        e.preventDefault()
        setDrafts((prev) => {
          const next = { ...prev }
          delete next[r.id]
          return next
        })
      }
    }
  }

  /** Excel'den bir sütun yapıştırılırsa satırları alt alta doldur. */
  const onTopicPaste = (e: ClipboardEvent<HTMLInputElement>, index: number) => {
    const text = e.clipboardData.getData("text")
    const lines = text.replace(/\r/g, "").split("\n")
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
    if (lines.length < 2) return
    e.preventDefault()
    const targets = visible.slice(index, index + lines.length)
    setDrafts((prev) => {
      const next = { ...prev }
      targets.forEach((r, i) => {
        const cur = prev[r.id] ?? { topic: r.topic, room: r.room ?? "" }
        next[r.id] = { ...cur, topic: lines[i].split("\t")[0].trim() }
      })
      return next
    })
    notify(`${targets.length} satıra yapıştırıldı`)
  }

  const copyLast = (r: Row) => {
    if (r.last?.topic) setDraft(r, { topic: r.last.topic })
  }

  if (loading) return <LoadingState />
  if (error)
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
  if (rows.length === 0) return <EmptyState title="Programa atanmış ÖÇG yok" hint="Önce gruplara gün/saat ataması yapın." />

  const days = [...dayCounts.keys()].sort((a, b) => a - b)

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-2xl bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Gün">
          <FilterChip active={day === "all"} onClick={() => setDay("all")}>
            Tüm günler <span className="opacity-60">{rows.length}</span>
          </FilterChip>
          {days.map((d) => (
            <FilterChip key={d} active={day === d} onClick={() => setDay(d)}>
              {DAY_NAMES[d % 7]} <span className="opacity-60">{dayCounts.get(d)}</span>
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={search} onChange={setSearch} placeholder="Grup, öğretmen veya konu ara" className="w-full sm:w-72" />
          <select
            aria-label="Öğretmen"
            className="h-9 !w-auto max-w-[14rem] rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700"
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
          >
            <option value="all">Tüm öğretmenler</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {teacherName(t)}
              </option>
            ))}
          </select>
          <select
            aria-label="Sınıf düzeyi"
            className="h-9 !w-auto rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700"
            value={String(level)}
            onChange={(e) => setLevel(e.target.value === "all" ? "all" : Number(e.target.value))}
          >
            <option value="all">Tüm düzeyler</option>
            {GRADE_LEVELS.map((g) => (
              <option key={g} value={g}>
                {g}. sınıf
              </option>
            ))}
          </select>
          <FilterChip
            active={staleOnly}
            onClick={() => setStaleOnly((v) => !v)}
            title="Son işlenen konuyla aynı kalan, yani bir sonraki konusu henüz girilmemiş ÖÇG'ler"
          >
            <AlertCircle className="h-3.5 w-3.5" /> Konusu güncellenmemiş {staleCount}
          </FilterChip>
        </div>
        <p className="text-xs text-gray-500">
          Konuyu yazıp <kbd className="rounded border px-1">Enter</kbd> ile alttaki satıra geçin; tüm değişiklikleri{" "}
          <kbd className="rounded border px-1">Ctrl/⌘ S</kbd> ya da Kaydet ile birlikte kaydedin. Excel&apos;den bir sütun
          yapıştırırsanız alt alta satırlara dağıtılır.
        </p>
      </div>

      {visible.length === 0 ? (
        <EmptyState title={staleOnly ? "Konusu güncellenmemiş ÖÇG yok" : "Filtrelere uyan ÖÇG yok"} />
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="sticky top-0 z-10 bg-gray-50 text-left text-xs font-medium text-gray-500">
              <tr>
                <th className="w-24 px-3 py-2">Saat</th>
                <th className="w-44 px-3 py-2">Grup</th>
                <th className="w-44 px-3 py-2">Öğretmen</th>
                <th className="px-3 py-2">Konu</th>
                <th className="w-44 px-3 py-2">Derslik</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r, i) => {
                const v = valueOf(r)
                const isChanged = changedIds.has(r.id)
                const stale = isStale(r, v.topic)
                const empty = emptyTopicIds.has(r.id)
                const dayHeader = day === "all" && (i === 0 || visible[i - 1].dayOfWeek !== r.dayOfWeek)
                return (
                  <FragmentRow key={r.id} dayHeader={dayHeader ? DAY_NAMES[r.dayOfWeek % 7] : null}>
                    <tr
                      className={cn(
                        "border-t border-gray-100 align-top",
                        isChanged ? "bg-amber-50/70" : justSaved.has(r.id) ? "bg-emerald-50/60" : "hover:bg-gray-50/60"
                      )}
                    >
                      <td className="px-3 py-2 tabular-nums text-gray-600">
                        {hhmm(r.startTime)}–{hhmm(r.endTime)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-gray-900">{r.group.name}</div>
                        <div className="text-xs text-gray-500">
                          {r.group.gradeLevels.length ? formatClubGradeLevels(r.group.gradeLevels) : "Tüm düzeyler"} ·{" "}
                          {r.group.studentCount} öğr.
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-gray-800">{teacherName(r.teacher)}</div>
                        {r.teacher.subject && <div className="text-xs text-gray-500">{r.teacher.subject}</div>}
                      </td>
                      <td className="px-3 py-2">
                        <div className="relative">
                          <input
                            ref={(el) => {
                              if (el) topicRefs.current.set(r.id, el)
                              else topicRefs.current.delete(r.id)
                            }}
                            aria-label={`${r.group.name} ${DAY_NAMES[r.dayOfWeek % 7]} ${hhmm(r.startTime)} konusu`}
                            list={`topic-sugg-${r.teacher.id}`}
                            value={v.topic}
                            onChange={(e) => setDraft(r, { topic: e.target.value })}
                            onKeyDown={(e) => onTopicKey(e, i)}
                            onPaste={(e) => onTopicPaste(e, i)}
                            onFocus={(e) => e.currentTarget.select()}
                            className={cn(
                              "h-9 w-full rounded-lg border bg-white px-2.5 pr-8 text-sm text-gray-900 focus:outline-none focus:ring-2",
                              empty
                                ? "border-rose-300 focus:ring-rose-200"
                                : isChanged
                                  ? "border-amber-300 focus:ring-amber-200"
                                  : "border-gray-200 focus:ring-indigo-200"
                            )}
                            placeholder="Konu yazın"
                          />
                          {justSaved.has(r.id) && !isChanged && (
                            <Check className="absolute right-2.5 top-2.5 h-4 w-4 text-emerald-600" aria-label="Kaydedildi" />
                          )}
                        </div>
                        {r.last?.topic && (
                          <div className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                            <History className="h-3 w-3 shrink-0" />
                            <span className="truncate" title={r.last.topic}>
                              {SHORT_DATE.format(new Date(`${r.last.date}T00:00:00Z`))} işlenen: {r.last.topic}
                            </span>
                            {stale ? (
                              <span className="ml-1 shrink-0 rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800">
                                aynı
                              </span>
                            ) : v.topic.trim() !== r.last.topic.trim() ? (
                              <button
                                type="button"
                                className="ml-1 shrink-0 text-indigo-600 hover:underline"
                                onClick={() => copyLast(r)}
                                title="Son işlenen konuyu tekrar yaz"
                              >
                                tekrarla
                              </button>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          aria-label={`${r.group.name} dersliği`}
                          list="study-room-sugg"
                          value={v.room}
                          onChange={(e) => setDraft(r, { room: e.target.value })}
                          className={cn(
                            "h-9 w-full rounded-lg border bg-white px-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2",
                            isChanged && v.room.trim() !== (r.room ?? "").trim()
                              ? "border-amber-300 focus:ring-amber-200"
                              : "border-gray-200 focus:ring-indigo-200"
                          )}
                          placeholder="—"
                        />
                      </td>
                    </tr>
                  </FragmentRow>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {Object.entries(suggestions).map(([tid, list]) => (
        <datalist key={tid} id={`topic-sugg-${tid}`}>
          {list.slice(0, 40).map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      ))}
      <datalist id="study-room-sugg">
        {rooms.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>

      {dirty && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
          <p className="text-sm text-gray-700">
            <span className="font-semibold">{changed.length}</span> ÖÇG&apos;de kaydedilmemiş değişiklik
            {emptyTopicIds.size > 0 && <span className="ml-2 text-rose-700">· {emptyTopicIds.size} satırda konu boş</span>}
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={saving} onClick={() => setDrafts({})}>
              <RotateCcw className="h-4 w-4" /> Vazgeç
            </Button>
            <Button size="sm" disabled={saving} onClick={() => void save()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Kaydet
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function FragmentRow({ dayHeader, children }: { dayHeader: string | null; children: ReactNode }) {
  return (
    <>
      {dayHeader && (
        <tr className="border-t border-gray-200 bg-gray-50/80">
          <td colSpan={5} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-gray-600">
            {dayHeader}
          </td>
        </tr>
      )}
      {children}
    </>
  )
}
