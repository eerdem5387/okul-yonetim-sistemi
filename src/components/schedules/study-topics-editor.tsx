"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react"
import { AlertCircle, CalendarClock, Check, UserPen, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, CopyCheck, History, Keyboard, Loader2, RotateCcw, Save } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { EmptyState, LoadingState, SearchField, normalizeSearch } from "@/components/schedules/schedule-ui"
import { formatClubGradeLevels } from "@/lib/club-grade-levels"
import { DAY_NAMES } from "@/lib/schedules/lesson-slots"

type Row = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
  topic: string
  /** Konuyu en son giren personel */
  topicSetByName?: string | null
  topicSetAt?: string | null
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

const LONG_DATE = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" })
const DAY_DATE = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" })
const TIME = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" })
const minutes = (t: string) => {
  const [h, m] = t.slice(0, 5).split(":").map(Number)
  return h * 60 + (m || 0)
}
const blockKey = (r: Pick<Row, "dayOfWeek" | "group">) => `${r.dayOfWeek}|${r.group.id}`
const jsDow = (d: Date) => (d.getDay() === 0 ? 7 : d.getDay())
const plusDays = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/** Bugüne göre satırın durumu: yalnızca bugünün etütleri için. */
type RowTiming = { state: "upcoming" | "running" | "done" | null; appliesTo: Date }

/**
 * Satıra yazılan konunun işleneceği gün: haftanın o günü henüz gelmediyse bu hafta; geçtiyse, bugün
 * o etüt bittiyse ya da şu an işleniyorsa gelecek hafta.
 */
function rowTiming(row: Pick<Row, "dayOfWeek" | "startTime" | "endTime">, now: Date): RowTiming {
  const today = jsDow(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  if (row.dayOfWeek === today) {
    if (nowMin >= minutes(row.endTime)) return { state: "done", appliesTo: plusDays(now, 7) }
    // İşlenmekte olan etüt eski konusuyla kayda geçer (sunucu anlık kaydeder); yeni konu gelecek hafta
    if (nowMin >= minutes(row.startTime)) return { state: "running", appliesTo: plusDays(now, 7) }
    return { state: "upcoming", appliesTo: now }
  }
  const diff = row.dayOfWeek > today ? row.dayOfWeek - today : row.dayOfWeek - today + 7
  return { state: null, appliesTo: plusDays(now, diff) }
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
  /** Tek satır "Konuyu işle" ile kaydediliyor */
  const [savingRow, setSavingRow] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [justSaved, setJustSaved] = useState<Set<string>>(new Set())

  const [day, setDay] = useState<number | "all">("all")
  const [teacherId, setTeacherId] = useState("all")
  const [level, setLevel] = useState<number | "all">("all")
  const [search, setSearch] = useState("")
  const [staleOnly, setStaleOnly] = useState(false)

  const topicRefs = useRef(new Map<string, HTMLInputElement>())

  // Gerçek saat: bugünün etütlerinden hangisinin bittiği dakika dakika güncellenir
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(t)
  }, [])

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

  /** Kayıttan sonra yalnızca "konuyu giren" bilgisini sunucudan al (taslaklar ve diğer alanlar korunur) */
  const refreshAuthors = useCallback(async () => {
    try {
      const res = await fetch("/api/study-groups/topics", { cache: "no-store" })
      if (!res.ok) return
      const data = (await res.json().catch(() => ({}))) as { rows?: Row[] }
      const byId = new Map((data.rows ?? []).map((r) => [r.id, r]))
      setRows((prev) =>
        prev.map((r) => {
          const fresh = byId.get(r.id)
          return fresh ? { ...r, topicSetByName: fresh.topicSetByName, topicSetAt: fresh.topicSetAt } : r
        })
      )
    } catch {
      // bilgi amaçlı; sessizce geç
    }
  }, [])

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
            a.group.name.localeCompare(b.group.name, "tr", { numeric: true }) ||
            a.group.id.localeCompare(b.group.id) ||
            a.startTime.localeCompare(b.startTime)
        ),
    [baseFiltered, day, staleOnly, valueOf, changedIds]
  )

  // ÖÇG blokları: aynı gün + aynı grup (genelde iki etüt saati) tek açılır satırda
  const [open, setOpen] = useState<Set<string>>(new Set())
  // Arama ya da "girilmemiş" filtresi açıkken eşleşen bloklar kendiliğinden açık
  const forceOpen = !!search.trim() || staleOnly
  const isOpen = (key: string) => forceOpen || open.has(key)
  const blocks = useMemo(() => {
    const out: { key: string; rows: Row[]; first: number }[] = []
    visible.forEach((r, i) => {
      const key = blockKey(r)
      const last = out[out.length - 1]
      if (last && last.key === key) last.rows.push(r)
      else out.push({ key, rows: [r], first: i })
    })
    return out
  }, [visible])
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const allOpen = blocks.length > 0 && blocks.every((b) => open.has(b.key))

  const setDraft = (r: Row, patch: Partial<Draft>) => {
    setJustSaved((s) => (s.has(r.id) ? new Set([...s].filter((x) => x !== r.id)) : s))
    setDrafts((prev) => ({ ...prev, [r.id]: { ...valueOf(r), ...patch } }))
  }

  /** Satırın konu kutusuna geç; satır kapalı bir ÖÇG'deyse önce o ÖÇG'yi aç. */
  const focusRow = (index: number) => {
    const target = visible[index]
    if (!target) return
    const focus = () => {
      const el = topicRefs.current.get(target.id)
      if (el) {
        el.focus()
        el.select()
        el.scrollIntoView({ block: "nearest" })
      }
    }
    const key = blockKey(target)
    if (!isOpen(key)) {
      setOpen((prev) => new Set(prev).add(key))
      requestAnimationFrame(() => requestAnimationFrame(focus))
    } else focus()
  }

  /** onlyId verilirse yalnızca o satır ("Konuyu işle"), yoksa tüm değişiklikler kaydedilir. */
  const save = useCallback(async (onlyId?: string) => {
    if (!dirty || saving || savingRow) return
    const list = onlyId ? changed.filter((c) => c.id === onlyId) : changed
    if (list.length === 0) return
    if (list.some((c) => emptyTopicIds.has(c.id))) {
      notify(onlyId ? "Konu boş bırakılamaz." : "Konu boş bırakılamaz. Kırmızı işaretli satırlara konu yazın.")
      return
    }
    if (onlyId) setSavingRow(onlyId)
    else setSaving(true)
    try {
      const res = await fetch("/api/study-groups/topics", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates: list }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error([data.error || `Konular kaydedilemedi (${res.status})`, data.detail].filter(Boolean).join(": "))
      const ids = new Set(list.map((c) => c.id))
      setRows((prev) =>
        prev.map((r) => {
          const c = list.find((x) => x.id === r.id)
          if (!c) return r
          return {
            ...r,
            topic: c.topic !== undefined ? c.topic.trim() : r.topic,
            room: c.room !== undefined ? c.room.trim() || null : r.room,
          }
        })
      )
      setDrafts((prev) => {
        if (!onlyId) return {}
        const next = { ...prev }
        delete next[onlyId]
        return next
      })
      setJustSaved((prev) => (onlyId ? new Set([...prev, onlyId]) : ids))
      if (!onlyId) notify(`${ids.size} ÖÇG güncellendi`)
      // Konuyu giren kişi ve saat için listeyi tazele (taslaklar korunur)
      void refreshAuthors()
      onSaved?.()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Konular kaydedilemedi")
    } finally {
      setSaving(false)
      setSavingRow(null)
    }
  }, [dirty, saving, savingRow, emptyTopicIds, changed, onSaved, refreshAuthors])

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

  const today = jsDow(now)
  const days = [...dayCounts.keys()].sort((a, b) => a - b)
  /** Gün sekmesinde gösterilen tarih: o günün sıradaki (henüz bitmemiş) etütlerinin tarihi */
  const dayDate = (d: number) => {
    const dayRows = rows.filter((r) => r.dayOfWeek === d)
    const pending = dayRows.find((r) => {
      const st = rowTiming(r, now).state
      return st !== "done" && st !== "running"
    })
    return rowTiming(pending ?? dayRows[0], now).appliesTo
  }
  const selectedDoneCount =
    day !== "all" && day === today ? visible.filter((r) => rowTiming(r, now).state === "done").length : 0
  const selectedRunningCount =
    day !== "all" && day === today ? visible.filter((r) => rowTiming(r, now).state === "running").length : 0

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-white shadow-sm">
        {/* Bugün bilgisi */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-gray-100 px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-gray-900">
            <CalendarClock className="h-4 w-4 text-indigo-600" />
            <span>
              Bugün <span className="font-semibold">{LONG_DATE.format(now)} {DAY_NAMES[today % 7]}</span>
            </span>
            <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs tabular-nums text-gray-600">{TIME.format(now)}</span>
          </div>
          <p className="text-xs text-gray-500">
            Yazdığınız konu, satırda görünen tarihteki etütte işlenir. Bugün biten ya da şu an işlenen etüde yazılan konu gelecek haftaya geçer.
          </p>
        </div>

        {/* Gün sekmeleri */}
        <div className="grid grid-cols-3 gap-2 p-3 sm:grid-cols-4 lg:grid-cols-7" role="tablist" aria-label="Gün">
          <DayTab active={day === "all"} onClick={() => setDay("all")} title="Tüm günler" sub="Haftanın tamamı" count={rows.length} />
          {days.map((d) => (
            <DayTab
              key={d}
              active={day === d}
              onClick={() => setDay(d)}
              title={DAY_NAMES[d % 7]}
              sub={DAY_DATE.format(dayDate(d))}
              count={dayCounts.get(d) ?? 0}
              isToday={d === today}
            />
          ))}
        </div>

        {/* Filtreler */}
        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-3 py-3">
          <SearchField value={search} onChange={setSearch} placeholder="Grup, öğretmen veya konu ara" className="w-full sm:w-64" />
          <SelectBox label="Öğretmen" value={teacherId} onChange={setTeacherId}>
            <option value="all">Tüm öğretmenler</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {teacherName(t)}
              </option>
            ))}
          </SelectBox>
          <SelectBox
            label="Sınıf düzeyi"
            value={String(level)}
            onChange={(v) => setLevel(v === "all" ? "all" : Number(v))}
          >
            <option value="all">Tüm düzeyler</option>
            {GRADE_LEVELS.map((g) => (
              <option key={g} value={g}>
                {g}. sınıf
              </option>
            ))}
          </SelectBox>
          <button
            type="button"
            aria-pressed={staleOnly}
            onClick={() => setStaleOnly((v) => !v)}
            title="Son işlenen konuyla aynı kalan, yani sıradaki konusu henüz girilmemiş ÖÇG'ler"
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition sm:ml-auto",
              staleOnly
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
            )}
          >
            <AlertCircle className="h-4 w-4" />
            Sıradaki konusu girilmemiş
            <span
              className={cn(
                "rounded-full px-1.5 text-xs tabular-nums",
                staleCount > 0 ? "bg-amber-200 text-amber-900" : "bg-gray-100 text-gray-500"
              )}
            >
              {staleCount}
            </span>
          </button>
        </div>
      </div>

      {day !== "all" && visible.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-sm">
          <span className="font-semibold text-gray-900">
            {DAY_NAMES[day % 7]}, {LONG_DATE.format(dayDate(day))} etütleri
          </span>
          {day === today && (
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">Bugün</span>
          )}
          {selectedDoneCount + selectedRunningCount > 0 && (
            <span className="text-xs text-gray-500">
              {[
                selectedDoneCount > 0 ? `${selectedDoneCount} etüt bugün tamamlandı` : "",
                selectedRunningCount > 0 ? `${selectedRunningCount} etüt şu an işleniyor` : "",
              ]
                .filter(Boolean)
                .join(", ")}
              ; bunlara yazılan konu {LONG_DATE.format(plusDays(now, 7))} için geçerli.
            </span>
          )}
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState title={staleOnly ? "Sıradaki konusu girilmemiş ÖÇG yok" : "Filtrelere uyan ÖÇG yok"} />
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-2.5">
            <p className="text-xs text-gray-500">
              <span className="font-semibold text-gray-700">{blocks.length}</span> ÖÇG ·{" "}
              <span className="font-semibold text-gray-700">{visible.length}</span> etüt saati
              {forceOpen && " · filtre açıkken eşleşen ÖÇG'ler açık gösterilir"}
            </p>
            {!forceOpen && (
              <button
                type="button"
                onClick={() => setOpen(allOpen ? new Set() : new Set(blocks.map((b) => b.key)))}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                {allOpen ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
                {allOpen ? "Tümünü kapat" : "Tümünü aç"}
              </button>
            )}
          </div>
          <table className="w-full min-w-[860px] table-fixed text-sm">
            <colgroup>
              <col className="w-[8.5rem]" />
              <col className="w-[12rem]" />
              <col />
              <col className="w-[14rem]" />
            </colgroup>
            <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-2.5">Saat</th>
                <th className="px-3 py-2.5">Öğretmen</th>
                <th className="px-3 py-2.5">Konu</th>
                <th className="px-3 py-2.5 pr-4">Derslik</th>
              </tr>
            </thead>
            <tbody>
              {blocks.map((b, bi) => {
                const g = b.rows[0].group
                const opened = isOpen(b.key)
                const dayHeader =
                  day === "all" && (bi === 0 || blocks[bi - 1].rows[0].dayOfWeek !== b.rows[0].dayOfWeek)
                    ? {
                        name: DAY_NAMES[b.rows[0].dayOfWeek % 7],
                        date: LONG_DATE.format(dayDate(b.rows[0].dayOfWeek)),
                        isToday: b.rows[0].dayOfWeek === today,
                      }
                    : null
                const teachersInBlock = [...new Set(b.rows.map((r) => teacherName(r.teacher)))]
                const blockChanged = b.rows.filter((r) => changedIds.has(r.id)).length
                const blockStale = b.rows.filter((r) => isStale(r, valueOf(r).topic)).length
                const blockEmpty = b.rows.some((r) => emptyTopicIds.has(r.id))
                const blockSaved = b.rows.some((r) => justSaved.has(r.id)) && blockChanged === 0
                const running = b.rows.some((r) => rowTiming(r, now).state === "running")
                return (
                  <FragmentRow key={b.key} dayHeader={dayHeader}>
                    <tr className={cn("border-t border-gray-200", opened ? "bg-indigo-50/40" : "hover:bg-gray-50")}>
                      <td colSpan={4} className="p-0">
                        <button
                          type="button"
                          aria-expanded={opened}
                          onClick={() => !forceOpen && toggle(b.key)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
                        >
                          <ChevronRight
                            className={cn("h-4 w-4 shrink-0 text-gray-400 transition-transform", opened && "rotate-90 text-indigo-600")}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-semibold text-gray-900">{g.name}</span>
                              <span className="text-xs text-gray-500">
                                {g.gradeLevels.length ? formatClubGradeLevels(g.gradeLevels) : "Tüm düzeyler"} · {g.studentCount} öğrenci
                              </span>
                              <span className="text-xs text-gray-500">· {teachersInBlock.join(", ")}</span>
                            </span>
                            {!opened && (
                              <span className="mt-1 flex flex-col gap-0.5 text-xs text-gray-600">
                                {b.rows.map((r) => (
                                  <span key={r.id} className="flex min-w-0 gap-2">
                                    <span className="shrink-0 tabular-nums text-gray-400">{hhmm(r.startTime)}</span>
                                    <span className={cn("truncate", changedIds.has(r.id) && "font-medium text-amber-800")}>
                                      {valueOf(r).topic || "—"}
                                    </span>
                                  </span>
                                ))}
                              </span>
                            )}
                          </span>
                          <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                            {running && (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Şu an işleniyor
                              </span>
                            )}
                            {blockEmpty && (
                              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Konu boş</span>
                            )}
                            {blockChanged > 0 && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                {blockChanged} değişiklik
                              </span>
                            )}
                            {blockSaved && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <Check className="h-3 w-3" /> Kaydedildi
                              </span>
                            )}
                            {blockStale > 0 && blockChanged === 0 && (
                              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
                                {blockStale} konu değişmedi
                              </span>
                            )}
                            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-gray-500 ring-1 ring-inset ring-gray-200">
                              {b.rows.length} saat
                            </span>
                          </span>
                        </button>
                      </td>
                    </tr>
                    {opened &&
                      b.rows.map((r, ri) => {
                        const i = b.first + ri
                        const v = valueOf(r)
                        const isChanged = changedIds.has(r.id)
                        const stale = isStale(r, v.topic)
                        const empty = emptyTopicIds.has(r.id)
                        const timing = rowTiming(r, now)
                        const roomChanged = v.room.trim() !== (r.room ?? "").trim()
                        const prev = ri > 0 ? valueOf(b.rows[ri - 1]) : null
                        return (
                          <tr
                            key={r.id}
                            className={cn(
                              "align-top",
                              isChanged ? "bg-amber-50/60" : justSaved.has(r.id) ? "bg-emerald-50/50" : "bg-white"
                            )}
                          >
                            <td className="py-3 pl-11 pr-2">
                              <div className="whitespace-nowrap font-medium tabular-nums text-gray-900">
                                {hhmm(r.startTime)}–{hhmm(r.endTime)}
                              </div>
                              {timing.state && <TimingBadge state={timing.state} next={timing.appliesTo} />}
                            </td>
                            <td className="px-3 py-3">
                              <div className="truncate text-gray-900" title={teacherName(r.teacher)}>
                                {teacherName(r.teacher)}
                              </div>
                              {r.teacher.subject && (
                                <div className="mt-0.5 truncate text-xs text-gray-500" title={r.teacher.subject}>
                                  {r.teacher.subject}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-start gap-2">
                              <div className="relative min-w-0 flex-1">
                                <input
                                  ref={(el) => {
                                    if (el) topicRefs.current.set(r.id, el)
                                    else topicRefs.current.delete(r.id)
                                  }}
                                  aria-label={`${g.name} ${DAY_NAMES[r.dayOfWeek % 7]} ${hhmm(r.startTime)} konusu`}
                                  list={`topic-sugg-${r.teacher.id}`}
                                  value={v.topic}
                                  onChange={(e) => setDraft(r, { topic: e.target.value })}
                                  onKeyDown={(e) => onTopicKey(e, i)}
                                  onPaste={(e) => onTopicPaste(e, i)}
                                  onFocus={(e) => e.currentTarget.select()}
                                  title={v.topic}
                                  className={cn(
                                    "h-10 w-full rounded-lg border bg-white px-3 pr-9 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2",
                                    empty
                                      ? "border-rose-300 focus:ring-rose-200"
                                      : isChanged && v.topic.trim() !== r.topic.trim()
                                        ? "border-amber-400 focus:ring-amber-200"
                                        : "border-gray-200 focus:ring-indigo-200"
                                  )}
                                  placeholder="Konu yazın"
                                />
                                {justSaved.has(r.id) && !isChanged && (
                                  <Check className="absolute right-3 top-3 h-4 w-4 text-emerald-600" aria-label="Kaydedildi" />
                                )}
                              </div>
                              {isChanged && (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-10 shrink-0 bg-amber-500 text-white hover:bg-amber-600"
                                  disabled={empty || saving || savingRow !== null}
                                  onClick={() => void save(r.id)}
                                  title="Yalnızca bu satırı hemen kaydeder"
                                >
                                  {savingRow === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Konuyu işle"}
                                </Button>
                              )}
                              </div>
                              <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                                {prev && prev.topic.trim() && prev.topic.trim() !== v.topic.trim() && (
                                  <button
                                    type="button"
                                    className="inline-flex shrink-0 items-center gap-1 font-medium text-indigo-600 hover:underline"
                                    onClick={() => setDraft(r, { topic: prev.topic })}
                                    title={`Üstteki saatin konusu: ${prev.topic}`}
                                  >
                                    <CopyCheck className="h-3.5 w-3.5" /> Üst saatle aynı yap
                                  </button>
                                )}
                                {r.topicSetByName && !isChanged && (
                                  <span
                                    className="inline-flex shrink-0 items-center gap-1 text-gray-600"
                                    title={r.topicSetAt ? `Giriş: ${new Date(r.topicSetAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}` : undefined}
                                  >
                                    <UserPen className="h-3.5 w-3.5" /> {r.topicSetByName}
                                  </span>
                                )}
                                {r.last?.topic && (
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <History className="h-3.5 w-3.5 shrink-0" />
                                    <span className="shrink-0">
                                      Son işlenen ({SHORT_DATE.format(new Date(`${r.last.date}T00:00:00Z`))}):
                                    </span>
                                    <span className="truncate text-gray-700" title={r.last.topic}>
                                      {r.last.topic}
                                    </span>
                                    {stale ? (
                                      <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-px text-[11px] font-semibold text-amber-800">
                                        değişmedi
                                      </span>
                                    ) : v.topic.trim() !== r.last.topic.trim() ? (
                                      <button
                                        type="button"
                                        className="shrink-0 font-medium text-indigo-600 hover:underline"
                                        onClick={() => copyLast(r)}
                                        title="Son işlenen konuyu tekrar yaz"
                                      >
                                        Tekrarla
                                      </button>
                                    ) : null}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 pr-4">
                              <input
                                aria-label={`${g.name} ${hhmm(r.startTime)} dersliği`}
                                list="study-room-sugg"
                                value={v.room}
                                onChange={(e) => setDraft(r, { room: e.target.value })}
                                title={v.room}
                                className={cn(
                                  "h-10 w-full rounded-lg border bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2",
                                  isChanged && roomChanged
                                    ? "border-amber-400 focus:ring-amber-200"
                                    : "border-gray-200 focus:ring-indigo-200"
                                )}
                                placeholder="Derslik"
                              />
                            </td>
                          </tr>
                        )
                      })}
                  </FragmentRow>
                )
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">
            <span className="flex items-center gap-1.5 font-medium text-gray-600">
              <Keyboard className="h-3.5 w-3.5" /> Kısayollar
            </span>
            <span><Kbd>Enter</Kbd> sonraki saat (sonraki ÖÇG kendiliğinden açılır)</span>
            <span><Kbd>↑</Kbd> <Kbd>↓</Kbd> satırlar arası</span>
            <span><Kbd>Esc</Kbd> satırı geri al</span>
            <span><Kbd>Ctrl/⌘ S</Kbd> kaydet</span>
            <span>Excel&apos;den kopyalanan sütun alt alta dağıtılır</span>
          </div>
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
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
          <p className="text-sm text-gray-700">
            <span className="font-semibold">{changed.length}</span> satırda işlenmemiş değişiklik
            {emptyTopicIds.size > 0 && <span className="ml-2 text-rose-700">· {emptyTopicIds.size} satırda konu boş</span>}
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={saving} onClick={() => setDrafts({})}>
              <RotateCcw className="h-4 w-4" /> Vazgeç
            </Button>
            <Button size="sm" disabled={saving} onClick={() => void save()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {changed.length > 1 ? "Tümünü işle" : "Konuyu işle"}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-gray-200 bg-gray-50 px-1.5 py-px font-sans text-[11px] text-gray-700">{children}</kbd>
  )
}

function DayTab({
  active,
  onClick,
  title,
  sub,
  count,
  isToday,
}: {
  active: boolean
  onClick: () => void
  title: string
  sub: string
  count: number
  isToday?: boolean
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "relative flex min-h-[3.75rem] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
        active ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-gray-200 bg-white hover:bg-gray-50"
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className={cn("text-sm font-semibold", active ? "text-indigo-900" : "text-gray-900")}>{title}</span>
        <span className={cn("text-xs tabular-nums", active ? "text-indigo-700" : "text-gray-400")}>{count}</span>
      </span>
      <span className={cn("mt-0.5 flex items-center gap-1.5 text-xs", active ? "text-indigo-700" : "text-gray-500")}>
        {sub}
        {isToday && (
          <span className="rounded-full bg-indigo-600 px-1.5 py-px text-[10px] font-semibold text-white">Bugün</span>
        )}
      </span>
    </button>
  )
}

function SelectBox({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  children: ReactNode
}) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 max-w-[15rem] appearance-none truncate rounded-lg border border-gray-200 bg-white pl-3 pr-9 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
    </div>
  )
}

function TimingBadge({ state, next }: { state: NonNullable<RowTiming["state"]>; next: Date }) {
  if (state === "running")
    return (
      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Şu an işleniyor · değişiklik gelecek haftaya
      </span>
    )
  if (state === "done")
    return (
      <span
        className="mt-1 inline-block rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600"
        title={`Bugünkü etüt bitti; yazılan konu ${LONG_DATE.format(next)} için geçerli`}
      >
        Bitti · sıradaki {DAY_DATE.format(next)}
      </span>
    )
  return (
    <span className="mt-1 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
      Bugün
    </span>
  )
}

function FragmentRow({
  dayHeader,
  children,
}: {
  dayHeader: { name: string; date: string; isToday: boolean } | null
  children: ReactNode
}) {
  return (
    <>
      {dayHeader && (
        <tr className="border-t border-gray-200 bg-gray-50">
          <td colSpan={4} className="px-4 py-2">
            <span className="text-sm font-semibold text-gray-900">{dayHeader.name}</span>
            <span className="ml-2 text-xs text-gray-500">{dayHeader.date}</span>
            {dayHeader.isToday && (
              <span className="ml-2 rounded-full bg-indigo-600 px-1.5 py-px text-[10px] font-semibold text-white">Bugün</span>
            )}
          </td>
        </tr>
      )}
      {children}
    </>
  )
}
