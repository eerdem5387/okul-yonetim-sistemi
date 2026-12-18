"use client"

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  MapPin,
  UserPen,
  UserRound,
  Users,
} from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { EmptyState, LoadingState, SearchField, Segmented, normalizeSearch } from "@/components/schedules/schedule-ui"
import { effectiveClubGradeLevels, formatClubGradeLevels } from "@/lib/club-grade-levels"
import { DAY_NAMES } from "@/lib/schedules/lesson-slots"

type Attendance = { present: number; absent: number; late: number; excused: number }

type Entry = {
  date: string
  dayOfWeek: number
  startTime: string
  endTime: string
  sourceId: string
  groupKey: string
  topic: string | null
  /** Konuyu programa giren personel */
  topicSetByName: string | null
  teacherName: string | null
  room: string | null
  studentCount: number
  attendance: Attendance | null
  planned: boolean
}

type Group = { key: string; name: string; gradeLevels: number[]; studentCount: number; active: boolean }

type Payload = {
  from: string
  to: string
  today: string
  firstDate: string | null
  lastDate: string | null
  groups: Group[]
  entries: Entry[]
}

const GRADE_LEVELS = [5, 6, 7, 8, 9, 10, 11, 12]
const DAY_MS = 24 * 60 * 60 * 1000

/** ISO gün aritmetiği (saat dilimsiz, öğlen UTC) */
const toDate = (iso: string) => new Date(`${iso}T12:00:00Z`)
const addDays = (iso: string, n: number) => new Date(toDate(iso).getTime() + n * DAY_MS).toISOString().slice(0, 10)
const isoDow = (iso: string) => {
  const d = toDate(iso).getUTCDay()
  return d === 0 ? 7 : d
}
const mondayOf = (iso: string) => addDays(iso, -(isoDow(iso) - 1))
const todayTR = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date())

const DAY_MONTH = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" })
const DAY_MONTH_YEAR = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
const fmt = (iso: string) => DAY_MONTH.format(toDate(iso))
const fmtLong = (iso: string) => DAY_MONTH_YEAR.format(toDate(iso))
const weekLabel = (monday: string) => {
  const sunday = addDays(monday, 6)
  return `${fmt(monday)} – ${fmtLong(sunday)}`
}
const dayName = (dow: number) => DAY_NAMES[dow % 7]
const shortDay = (dow: number) => dayName(dow).slice(0, 3)

const attendanceText = (a: Attendance | null) => {
  if (!a) return null
  const came = a.present + a.late
  const total = came + a.absent + a.excused
  return { came, total }
}

type Mode = "week" | "group"
type RangePreset = "4w" | "12w" | "all" | "custom"

/**
 * ÖÇG konu geçmişi (analiz):
 * - Haftalık: seçilen haftada tüm ÖÇG'ler gün gün, hangi konu işlendi
 * - Grup bazında: tek grubun seçilen aralıkta işlediği tüm konular, haftalara bölünmüş
 */
export function StudyTopicHistory() {
  const [mode, setMode] = useState<Mode>("week")
  const today = useMemo(todayTR, [])
  const [weekStart, setWeekStart] = useState(() => mondayOf(today))
  const [groupKey, setGroupKey] = useState<string>("")
  const [preset, setPreset] = useState<RangePreset>("12w")
  const [customFrom, setCustomFrom] = useState(() => addDays(mondayOf(today), -7 * 11))
  const [customTo, setCustomTo] = useState(() => addDays(mondayOf(today), 6))
  const [search, setSearch] = useState("")
  const [groupSearch, setGroupSearch] = useState("")
  const [level, setLevel] = useState<number | "all">("all")
  const [showPlanned, setShowPlanned] = useState(true)

  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [exporting, setExporting] = useState(false)
  /** Grup listesi: mod değişse de korunur */
  const [groups, setGroups] = useState<Group[]>([])
  const [bounds, setBounds] = useState<{ first: string | null }>({ first: null })

  const range = useMemo(() => {
    if (mode === "week") return { from: weekStart, to: addDays(weekStart, 6) }
    const end = addDays(mondayOf(today), 6)
    if (preset === "4w") return { from: addDays(mondayOf(today), -21), to: end }
    if (preset === "12w") return { from: addDays(mondayOf(today), -77), to: end }
    if (preset === "all") {
      const first = bounds.first ? mondayOf(bounds.first) : addDays(mondayOf(today), -77)
      // Sunucu en fazla ~400 gün okur
      const min = addDays(end, -399)
      return { from: first < min ? min : first, to: end }
    }
    return customFrom <= customTo ? { from: customFrom, to: customTo } : { from: customTo, to: customFrom }
  }, [mode, weekStart, preset, customFrom, customTo, today, bounds.first])

  const load = useCallback(async () => {
    if (mode === "group" && !groupKey) {
      setLoading(false)
      setData(null)
      return
    }
    setLoading(true)
    setError("")
    try {
      const qs = new URLSearchParams({ from: range.from, to: range.to })
      if (mode === "group") qs.set("group", groupKey)
      const res = await fetch(`/api/study-groups/topic-history?${qs}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((body as { error?: string }).error || "Konu geçmişi alınamadı")
      const payload = body as Payload
      setData(payload)
      setGroups((prev) => (mode === "week" || prev.length === 0 ? payload.groups : prev))
      setBounds({ first: payload.firstDate })
    } catch (e) {
      setError(e instanceof Error ? e.message : "Konu geçmişi alınamadı")
    } finally {
      setLoading(false)
    }
  }, [mode, groupKey, range.from, range.to])

  useEffect(() => {
    void load()
  }, [load])

  const groupByKey = useMemo(() => new Map(groups.map((g) => [g.key, g])), [groups])
  const levelOk = useCallback(
    (g: Group | undefined) => level === "all" || (!!g && effectiveClubGradeLevels(g.gradeLevels).includes(level)),
    [level]
  )

  const openGroup = (key: string) => {
    setGroupKey(key)
    setMode("group")
  }

  const visibleEntries = useMemo(() => {
    if (!data) return []
    const q = normalizeSearch(search)
    return data.entries.filter((e) => {
      if (!showPlanned && e.planned) return false
      const g = groupByKey.get(e.groupKey)
      if (mode === "week" && !levelOk(g)) return false
      if (!q) return true
      return normalizeSearch([g?.name, e.topic, e.teacherName, e.room, e.topicSetByName].filter(Boolean).join(" ")).includes(q)
    })
  }, [data, search, showPlanned, groupByKey, levelOk, mode])

  const exportExcel = async () => {
    if (visibleEntries.length === 0) return
    setExporting(true)
    try {
      const ExcelJS = (await import("exceljs")).default
      const wb = new ExcelJS.Workbook()
      wb.creator = "Okul Yönetim Sistemi"
      const ws = wb.addWorksheet("Konu geçmişi", { views: [{ state: "frozen", ySplit: 1 }] })
      ws.columns = [
        { header: "Tarih", key: "date", width: 12 },
        { header: "Gün", key: "day", width: 11 },
        { header: "Saat", key: "time", width: 13 },
        { header: "Grup", key: "group", width: 32 },
        { header: "Düzey", key: "level", width: 16 },
        { header: "Konu", key: "topic", width: 48 },
        { header: "Konuyu giren", key: "author", width: 22 },
        { header: "Öğretmen", key: "teacher", width: 24 },
        { header: "Derslik", key: "room", width: 18 },
        { header: "Öğrenci", key: "students", width: 9 },
        { header: "Gelen", key: "came", width: 8 },
        { header: "Gelmeyen", key: "absent", width: 10 },
        { header: "Durum", key: "state", width: 12 },
      ]
      for (const e of visibleEntries) {
        const g = groupByKey.get(e.groupKey)
        const a = e.attendance
        ws.addRow({
          date: toDate(e.date),
          day: dayName(e.dayOfWeek),
          time: `${e.startTime}–${e.endTime}`,
          group: g?.name ?? e.groupKey.replace(/^t:/, ""),
          level: g ? formatClubGradeLevels(g.gradeLevels) : "",
          topic: e.topic ?? "",
          author: e.topicSetByName ?? "",
          teacher: e.teacherName ?? "",
          room: e.room ?? "",
          students: e.studentCount,
          came: a ? a.present + a.late : null,
          absent: a ? a.absent + a.excused : null,
          state: e.planned ? "Planlanan" : a ? "Yoklama alındı" : "İşlendi",
        })
      }
      ws.getColumn("date").numFmt = "dd.mm.yyyy"
      const header = ws.getRow(1)
      header.font = { bold: true, color: { argb: "FFFFFFFF" } }
      header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } }
      ws.autoFilter = { from: "A1", to: "M1" }
      const buffer = await wb.xlsx.writeBuffer()
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      const groupName = mode === "group" ? groupByKey.get(groupKey)?.name : null
      const slug = (groupName ?? "tum-ogc").toLocaleLowerCase("tr").replace(/[^a-z0-9çğıöşü]+/g, "-").replace(/^-|-$/g, "")
      a.href = url
      a.download = `ogc-konu-gecmisi-${slug}-${range.from}_${range.to}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      notify("Excel oluşturulamadı")
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label="Konu geçmişi görünümü"
            value={mode}
            onChange={setMode}
            options={[
              { id: "week" as const, label: "Haftalık", icon: <CalendarDays className="h-3.5 w-3.5" /> },
              { id: "group" as const, label: "Grup bazında", icon: <Users className="h-3.5 w-3.5" /> },
            ]}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={exporting || visibleEntries.length === 0}
            onClick={() => void exportExcel()}
            title="Görünen kayıtları Excel olarak indir"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Excel
          </Button>
        </div>

        {mode === "week" ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-0.5">
              <button
                type="button"
                aria-label="Önceki hafta"
                className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100"
                onClick={() => setWeekStart((w) => addDays(w, -7))}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <label className="relative cursor-pointer px-2 text-sm font-medium text-gray-800">
                {weekLabel(weekStart)}
                <input
                  type="date"
                  aria-label="Hafta seç"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  value={weekStart}
                  onChange={(e) => e.target.value && setWeekStart(mondayOf(e.target.value))}
                />
              </label>
              <button
                type="button"
                aria-label="Sonraki hafta"
                className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100"
                onClick={() => setWeekStart((w) => addDays(w, 7))}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            {weekStart !== mondayOf(today) && (
              <Button size="sm" variant="ghost" onClick={() => setWeekStart(mondayOf(today))}>
                Bu hafta
              </Button>
            )}
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Grup, konu, öğretmen ara"
              className="w-full sm:w-72"
            />
            <select
              aria-label="Sınıf düzeyi"
              className="h-9 !w-auto min-w-36 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700"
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
            <PlannedToggle value={showPlanned} onChange={setShowPlanned} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Tarih aralığı"
              className="h-9 !w-auto min-w-40 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700"
              value={preset}
              onChange={(e) => setPreset(e.target.value as RangePreset)}
            >
              <option value="4w">Son 4 hafta</option>
              <option value="12w">Son 12 hafta</option>
              <option value="all">Tüm kayıtlar</option>
              <option value="custom">Tarih aralığı seç…</option>
            </select>
            {preset === "custom" && (
              <div className="flex items-center gap-1.5 text-sm">
                <input
                  type="date"
                  aria-label="Başlangıç"
                  className="h-9 rounded-lg border border-gray-200 px-2"
                  value={customFrom}
                  onChange={(e) => e.target.value && setCustomFrom(e.target.value)}
                />
                <span className="text-gray-400">–</span>
                <input
                  type="date"
                  aria-label="Bitiş"
                  className="h-9 rounded-lg border border-gray-200 px-2"
                  value={customTo}
                  onChange={(e) => e.target.value && setCustomTo(e.target.value)}
                />
              </div>
            )}
            <span className="inline-flex items-center gap-1 text-xs text-gray-500">
              <CalendarRange className="h-3.5 w-3.5" />
              {fmt(range.from)} – {fmtLong(range.to)}
            </span>
            <SearchField value={search} onChange={setSearch} placeholder="Konu, öğretmen ara" className="w-full sm:w-64" />
            <PlannedToggle value={showPlanned} onChange={setShowPlanned} />
          </div>
        )}
        {bounds.first && (
          <p className="text-xs text-gray-500">
            Kayıtlar {fmtLong(bounds.first)} tarihinden itibaren tutuluyor. Konu, etüt saati bittiği anda kayda geçer.
          </p>
        )}
      </div>

      {mode === "group" ? (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <GroupList
            groups={groups}
            selected={groupKey}
            onSelect={setGroupKey}
            search={groupSearch}
            onSearch={setGroupSearch}
            level={level}
            onLevel={setLevel}
          />
          <div className="min-w-0">
            {!groupKey ? (
              <EmptyState title="Bir grup seçin" hint="Soldaki listeden grubu seçince işlenen tüm konular burada görünür." />
            ) : loading ? (
              <LoadingState />
            ) : error ? (
              <ErrorState message={error} onRetry={() => void load()} />
            ) : (
              <GroupTimeline group={groupByKey.get(groupKey)} entries={visibleEntries} today={today} />
            )}
          </div>
        </div>
      ) : loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : (
        <div className={cn("transition-opacity", loading && "opacity-60")}>
          <WeekBoard
            weekStart={weekStart}
            today={today}
            entries={visibleEntries}
            groupByKey={groupByKey}
            onOpenGroup={openGroup}
          />
        </div>
      )}
    </div>
  )
}

function PlannedToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-gray-600">
      <input type="checkbox" className="h-4 w-4 rounded" checked={value} onChange={(e) => onChange(e.target.checked)} />
      Planlananları göster
    </label>
  )
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <EmptyState
      title={message}
      action={
        <Button size="sm" variant="outline" onClick={onRetry}>
          Yeniden dene
        </Button>
      }
    />
  )
}

function AttendancePill({ a }: { a: Attendance | null }) {
  const t = attendanceText(a)
  if (!t) return null
  return (
    <span
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700"
      title="Yoklamada gelen / toplam"
    >
      {t.came}/{t.total} geldi
    </span>
  )
}

/** Konuyu programa giren personel (ör. rehberlik öğretmeni) */
function TopicAuthor({ name }: { name: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1 truncate text-[11px] text-indigo-700" title="Konuyu giren">
      <UserPen className="h-3 w-3 shrink-0" />
      <span className="truncate">Giren: {name}</span>
    </span>
  )
}

function Meta({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1 truncate">
      {icon}
      <span className="truncate">{children}</span>
    </span>
  )
}

/** Haftalık tablo: satırlar ÖÇG'ler, sütunlar günler */
function WeekBoard({
  weekStart,
  today,
  entries,
  groupByKey,
  onOpenGroup,
}: {
  weekStart: string
  today: string
  entries: Entry[]
  groupByKey: Map<string, Group>
  onOpenGroup: (key: string) => void
}) {
  const days = useMemo(() => {
    const base = [1, 2, 3, 4, 5]
    if (entries.some((e) => e.dayOfWeek === 6)) base.push(6)
    if (entries.some((e) => e.dayOfWeek === 7)) base.push(7)
    return base.map((dow) => ({ dow, date: addDays(weekStart, dow - 1) }))
  }, [entries, weekStart])

  const rows = useMemo(() => {
    const map = new Map<string, Entry[]>()
    for (const e of entries) {
      const list = map.get(e.groupKey) ?? []
      list.push(e)
      map.set(e.groupKey, list)
    }
    return [...map.entries()]
      .map(([key, list]) => ({ key, group: groupByKey.get(key), list }))
      .sort((a, b) =>
        (a.group?.name ?? a.key).localeCompare(b.group?.name ?? b.key, "tr", { numeric: true })
      )
  }, [entries, groupByKey])

  const done = entries.filter((e) => !e.planned)
  const topics = new Set(done.map((e) => e.topic).filter(Boolean))

  if (rows.length === 0) {
    return <EmptyState title="Bu haftada kayıt yok" hint="Önceki haftalara oklarla geçebilirsiniz." />
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-sm">
        <Stat label="Grup" value={rows.length} />
        <Stat label="İşlenen etüt" value={done.length} />
        <Stat label="Farklı konu" value={topics.size} />
        {entries.length > done.length && <Stat label="Planlanan" value={entries.length - done.length} muted />}
      </div>
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-32 border-b bg-gray-50 px-3 sm:w-56 py-2.5 text-left font-semibold text-gray-700">
                Grup
              </th>
              {days.map((d) => (
                <th
                  key={d.dow}
                  className={cn(
                    "border-b bg-gray-50 px-3 py-2.5 text-left font-semibold text-gray-700",
                    d.date === today && "bg-blue-50 text-blue-800"
                  )}
                >
                  {dayName(d.dow)}
                  <span className="ml-1.5 text-xs font-normal text-gray-500">{fmt(d.date)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, group, list }) => (
              <tr key={key} className="align-top">
                <td className="sticky left-0 z-10 max-w-32 border-b bg-white px-2 py-2.5 sm:max-w-none sm:px-3">
                  <button
                    type="button"
                    className="text-left font-semibold text-gray-900 hover:text-blue-700 hover:underline"
                    onClick={() => onOpenGroup(key)}
                    title="Grubun tüm konu geçmişini aç"
                  >
                    {group?.name ?? key.replace(/^t:/, "")}
                  </button>
                  <div className="mt-0.5 text-xs text-gray-500">
                    {group ? formatClubGradeLevels(group.gradeLevels) : "Silinmiş grup"}
                    {group && !group.active && " · pasif"}
                  </div>
                </td>
                {days.map((d) => {
                  const cell = list.filter((e) => e.date === d.date)
                  return (
                    <td key={d.dow} className={cn("border-b border-l border-gray-100 px-2 py-2", d.date === today && "bg-blue-50/30")}>
                      <div className="space-y-1.5">
                        {cell.map((e) => (
                          <EntryCard key={`${e.sourceId}|${e.date}`} e={e} />
                        ))}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function EntryCard({ e }: { e: Entry }) {
  return (
    <div
      className={cn(
        "rounded-lg border px-2 py-1.5",
        e.planned ? "border-dashed border-gray-300 bg-gray-50/60" : "border-gray-200 bg-white"
      )}
    >
      <div className="flex items-center justify-between gap-1 text-[11px] text-gray-500">
        <span className="whitespace-nowrap tabular-nums">
          {e.startTime}–{e.endTime}
        </span>
        {e.planned ? (
          <span className="rounded bg-gray-200 px-1 text-[10px] font-medium text-gray-600">Planlanan</span>
        ) : (
          <AttendancePill a={e.attendance} />
        )}
      </div>
      <div className={cn("mt-0.5 font-medium leading-snug", e.planned ? "text-gray-600" : "text-gray-900")}>
        {e.topic ?? <span className="italic text-gray-400">Konu girilmemiş</span>}
      </div>
      <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-gray-500">
        {e.teacherName && <Meta icon={<UserRound className="h-3 w-3" />}>{e.teacherName}</Meta>}
        {e.room && <Meta icon={<MapPin className="h-3 w-3" />}>{e.room}</Meta>}
      </div>
      {e.topicSetByName && <TopicAuthor name={e.topicSetByName} />}
    </div>
  )
}

function Stat({ label, value, muted }: { label: string; value: number; muted?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-baseline gap-1.5 rounded-lg bg-white px-3 py-1.5 shadow-sm",
        muted && "text-gray-500"
      )}
    >
      <span className="text-base font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-gray-500">{label}</span>
    </span>
  )
}

function GroupList({
  groups,
  selected,
  onSelect,
  search,
  onSearch,
  level,
  onLevel,
}: {
  groups: Group[]
  selected: string
  onSelect: (key: string) => void
  search: string
  onSearch: (v: string) => void
  level: number | "all"
  onLevel: (v: number | "all") => void
}) {
  const q = normalizeSearch(search)
  const list = groups.filter(
    (g) =>
      (level === "all" || effectiveClubGradeLevels(g.gradeLevels).includes(level)) &&
      (!q || normalizeSearch(g.name).includes(q))
  )
  return (
    <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)] lg:overflow-hidden lg:flex lg:flex-col">
      <SearchField value={search} onChange={onSearch} placeholder="Grup ara" />
      <select
        aria-label="Sınıf düzeyi"
        className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700"
        value={String(level)}
        onChange={(e) => onLevel(e.target.value === "all" ? "all" : Number(e.target.value))}
      >
        <option value="all">Tüm düzeyler</option>
        {GRADE_LEVELS.map((g) => (
          <option key={g} value={g}>
            {g}. sınıf
          </option>
        ))}
      </select>
      <div className="max-h-64 space-y-0.5 overflow-y-auto lg:max-h-none lg:flex-1">
        {list.length === 0 && <p className="px-2 py-4 text-center text-xs text-gray-500">Grup bulunamadı</p>}
        {list.map((g) => (
          <button
            key={g.key}
            type="button"
            onClick={() => onSelect(g.key)}
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm",
              g.key === selected ? "bg-blue-600 text-white" : "text-gray-800 hover:bg-gray-100"
            )}
          >
            <span className="min-w-0 truncate font-medium">{g.name}</span>
            <span className={cn("shrink-0 text-xs", g.key === selected ? "text-blue-100" : "text-gray-500")}>
              {g.active ? formatClubGradeLevels(g.gradeLevels) : "pasif"}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Tek grubun konu geçmişi: haftalara bölünmüş zaman çizelgesi + konu özeti */
function GroupTimeline({ group, entries, today }: { group: Group | undefined; entries: Entry[]; today: string }) {
  const weeks = useMemo(() => {
    const map = new Map<string, Entry[]>()
    for (const e of entries) {
      const w = mondayOf(e.date)
      const list = map.get(w) ?? []
      list.push(e)
      map.set(w, list)
    }
    // En yeni hafta üstte; hafta içinde gün sırası
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [entries])

  const done = entries.filter((e) => !e.planned)
  const topicCounts = useMemo(() => {
    const m = new Map<string, { count: number; last: string }>()
    for (const e of done) {
      if (!e.topic) continue
      const cur = m.get(e.topic) ?? { count: 0, last: e.date }
      cur.count += 1
      if (e.date > cur.last) cur.last = e.date
      m.set(e.topic, cur)
    }
    return [...m.entries()].sort((a, b) => b[1].last.localeCompare(a[1].last))
  }, [done])
  const att = done.reduce(
    (acc, e) => {
      const t = attendanceText(e.attendance)
      if (t) {
        acc.came += t.came
        acc.total += t.total
      }
      return acc
    },
    { came: 0, total: 0 }
  )

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-lg font-semibold text-gray-900">{group?.name ?? "Grup"}</h3>
          {group && (
            <span className="text-sm text-gray-500">
              {formatClubGradeLevels(group.gradeLevels)} · {group.studentCount} öğrenci
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Stat label="İşlenen etüt" value={done.length} />
          <Stat label="Farklı konu" value={topicCounts.length} />
          {att.total > 0 && (
            <span className="inline-flex items-baseline gap-1.5 rounded-lg bg-white px-3 py-1.5 shadow-sm">
              <span className="text-base font-semibold tabular-nums">%{Math.round((att.came / att.total) * 100)}</span>
              <span className="text-xs text-gray-500">katılım</span>
            </span>
          )}
        </div>
        {topicCounts.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">İşlenen konular</p>
            <div className="flex flex-wrap gap-1.5">
              {topicCounts.map(([topic, info]) => (
                <span
                  key={topic}
                  className="inline-flex items-center gap-1.5 rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-xs text-indigo-800"
                  title={`Son: ${fmtLong(info.last)}`}
                >
                  {topic}
                  <span className="rounded-full bg-white px-1.5 text-[10px] font-semibold tabular-nums text-indigo-700">
                    {info.count}
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {weeks.length === 0 ? (
        <EmptyState title="Bu aralıkta kayıt yok" hint="Tarih aralığını genişletmeyi deneyin." />
      ) : (
        weeks.map(([monday, list]) => (
          <section key={monday} className="overflow-hidden rounded-2xl bg-white shadow-sm">
            <header className="flex items-center justify-between border-b bg-gray-50 px-4 py-2">
              <span className="text-sm font-semibold text-gray-800">{weekLabel(monday)}</span>
              {monday === mondayOf(today) && (
                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">Bu hafta</span>
              )}
            </header>
            <ul className="divide-y">
              {list.map((e) => (
                <li
                  key={`${e.sourceId}|${e.date}`}
                  className={cn("grid gap-x-4 gap-y-1 px-4 py-2.5 sm:grid-cols-[150px_1fr_auto]", e.planned && "bg-gray-50/60")}
                >
                  <div className="text-sm">
                    <span className={cn("font-medium", e.date === today ? "text-blue-700" : "text-gray-800")}>
                      {shortDay(e.dayOfWeek)} {fmt(e.date)}
                    </span>
                    <span className="ml-2 inline-flex items-center gap-1 text-xs tabular-nums text-gray-500">
                      <Clock className="h-3 w-3" />
                      {e.startTime}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className={cn("font-medium", e.planned ? "text-gray-600" : "text-gray-900")}>
                      {e.topic ?? <span className="italic text-gray-400">Konu girilmemiş</span>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-500">
                      {e.teacherName && <Meta icon={<UserRound className="h-3 w-3" />}>{e.teacherName}</Meta>}
                      {e.room && <Meta icon={<MapPin className="h-3 w-3" />}>{e.room}</Meta>}
                      {e.topicSetByName && <TopicAuthor name={e.topicSetByName} />}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 sm:justify-end">
                    {e.planned ? (
                      <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[11px] font-medium text-gray-600">Planlanan</span>
                    ) : (
                      <AttendancePill a={e.attendance} />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
