"use client"

import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Download,
  Loader2,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { getAuthHeaders } from "@/components/hr/hr-utils"
import { useStaffPermissions, checkNavPermission } from "@/hooks/use-staff-permissions"

type Kind = "CLASS" | "STUDY_GROUP" | "CLUB"
type Status = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED"
type KindFilter = "ETUT" | "ALL" | Kind
type Counts = Record<Status, number> & { total: number }

type Session = {
  key: string
  date: string
  dayOfWeek: number
  kind: Kind
  title: string
  subtitle: string
  startTime: string
  endTime: string
  room: string | null
  teacherId: string | null
  teacherName: string
  planned: boolean
  taken: boolean
  pending: boolean
  rosterCount: number | null
  counts: Counts
  enteredAt: string | null
  updatedAt: string | null
  enteredLate: boolean
}

type RecordRow = {
  id: string
  sessionKey: string
  date: string
  kind: Kind
  startTime: string
  endTime: string
  sessionTitle: string
  teacherName: string
  studentId: string
  studentName: string
  grade: string
  status: Status
  note: string | null
}

type Report = {
  dateFrom: string
  dateTo: string
  sessions: Session[]
  records: RecordRow[]
  teachers: { id: string; name: string }[]
  holidays: { name: string; startDate: string; endDate: string }[]
}

const KIND_OPTIONS: { id: KindFilter; label: string }[] = [
  { id: "ETUT", label: "ÖÇG + Kulüp" },
  { id: "STUDY_GROUP", label: "ÖÇG" },
  { id: "CLUB", label: "Kulüp" },
  { id: "CLASS", label: "Ders" },
  { id: "ALL", label: "Tümü" },
]

const KIND_LABEL: Record<Kind, string> = { CLASS: "Ders", STUDY_GROUP: "ÖÇG", CLUB: "Kulüp" }
const KIND_CLASS: Record<Kind, string> = {
  CLASS: "bg-slate-100 text-slate-700",
  STUDY_GROUP: "bg-violet-50 text-violet-700",
  CLUB: "bg-teal-50 text-teal-700",
}
const STATUS_LABEL: Record<Status, string> = {
  PRESENT: "Geldi",
  ABSENT: "Gelmedi",
  LATE: "Geç",
  EXCUSED: "İzinli",
}
const STATUS_CLASS: Record<Status, string> = {
  PRESENT: "bg-emerald-50 text-emerald-700",
  ABSENT: "bg-rose-50 text-rose-700",
  LATE: "bg-amber-50 text-amber-700",
  EXCUSED: "bg-sky-50 text-sky-700",
}
const DAY_NAMES = ["", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]

type View = "sessions" | "students" | "teachers"
type SessionFilter = "all" | "missing" | "taken" | "absent" | "late"

function localDateString(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function shiftDays(dateStr: string, n: number) {
  const d = new Date(`${dateStr}T12:00:00`)
  d.setDate(d.getDate() + n)
  return localDateString(d)
}

function trDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-")
  return `${d}.${m}.${y}`
}

function trTime(iso: string | null) {
  if (!iso) return ""
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function presets(today: string): { id: string; label: string; from: string; to: string }[] {
  const d = new Date(`${today}T12:00:00`)
  const dow = d.getDay() === 0 ? 7 : d.getDay()
  const weekStart = shiftDays(today, 1 - dow)
  const monthStart = `${today.slice(0, 8)}01`
  return [
    { id: "today", label: "Bugün", from: today, to: today },
    { id: "yesterday", label: "Dün", from: shiftDays(today, -1), to: shiftDays(today, -1) },
    { id: "week", label: "Bu hafta", from: weekStart, to: today },
    { id: "lastweek", label: "Geçen hafta", from: shiftDays(weekStart, -7), to: shiftDays(weekStart, -1) },
    { id: "30", label: "Son 30 gün", from: shiftDays(today, -29), to: today },
    { id: "month", label: "Bu ay", from: monthStart, to: today },
  ]
}

function pct(n: number, d: number) {
  if (!d) return "—"
  return `%${Math.round((n / d) * 100)}`
}

function StatusPills({ counts }: { counts: Counts }) {
  return (
    <div className="flex flex-wrap gap-1">
      {(["PRESENT", "ABSENT", "LATE", "EXCUSED"] as Status[]).map((s) =>
        counts[s] > 0 || s === "PRESENT" || s === "ABSENT" ? (
          <span
            key={s}
            className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${STATUS_CLASS[s]}`}
          >
            {STATUS_LABEL[s]} {counts[s]}
          </span>
        ) : null
      )}
    </div>
  )
}

function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string
  value: string | number
  hint?: string
  tone?: "default" | "good" | "bad" | "warn"
}) {
  const toneClass =
    tone === "bad"
      ? "text-rose-700"
      : tone === "good"
        ? "text-emerald-700"
        : tone === "warn"
          ? "text-amber-700"
          : "text-gray-900"
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="text-xs font-medium text-gray-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${toneClass}`}>{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-gray-500">{hint}</div> : null}
    </div>
  )
}

export default function YoklamalarPage() {
  const router = useRouter()
  const permState = useStaffPermissions()
  const canView = checkNavPermission(permState, "attendance_reports", "view", false)
  const canExport =
    permState.isSuperAdmin ||
    (permState.permissionKeys?.includes("attendance_reports.export") ?? false)

  const today = localDateString()
  const [dateFrom, setDateFrom] = useState(() => shiftDays(today, -6))
  const [dateTo, setDateTo] = useState(today)
  const [kind, setKind] = useState<KindFilter>("ETUT")
  const [teacherId, setTeacherId] = useState("")
  const [search, setSearch] = useState("")
  const [view, setView] = useState<View>("sessions")
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>("all")
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportType, setExportType] = useState<"ETUT" | "CLASS">("ETUT")
  const [exportDate, setExportDate] = useState(today)
  const [exportError, setExportError] = useState("")
  const [error, setError] = useState("")
  const [expanded, setExpanded] = useState<string | null>(null)

  useEffect(() => {
    if (!permState.permissionsLoaded) return
    if (permState.isSuperAdmin) return
    if (!canView) router.replace("/")
  }, [permState.permissionsLoaded, permState.isSuperAdmin, canView, router])

  const allowed = permState.isSuperAdmin || (permState.permissionsLoaded && canView)

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const params = new URLSearchParams({ dateFrom, dateTo, kind })
      const res = await fetch(`/api/attendance/reports?${params}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Yoklamalar alınamadı")
      setReport(data as Report)
    } catch (e) {
      setReport(null)
      setError(e instanceof Error ? e.message : "Yüklenemedi")
    } finally {
      setLoading(false)
    }
  }, [dateFrom, dateTo, kind])

  useEffect(() => {
    if (!allowed) return
    if (!dateFrom || !dateTo || dateFrom > dateTo) return
    void load()
  }, [allowed, load, dateFrom, dateTo])

  useEffect(() => setExpanded(null), [view, dateFrom, dateTo, kind])

  const q = search.trim().toLocaleLowerCase("tr")

  // Öğretmen + arama filtresi (oturum düzeyi)
  const scopedSessions = useMemo(() => {
    if (!report) return []
    return report.sessions.filter((s) => {
      if (teacherId && s.teacherId !== teacherId) return false
      return true
    })
  }, [report, teacherId])

  const scopedRecords = useMemo(() => {
    if (!report) return []
    const keys = new Set(scopedSessions.map((s) => s.key))
    return report.records.filter((r) => keys.has(r.sessionKey))
  }, [report, scopedSessions])

  const recordsBySession = useMemo(() => {
    const m = new Map<string, RecordRow[]>()
    for (const r of scopedRecords) {
      const list = m.get(r.sessionKey) ?? []
      list.push(r)
      m.set(r.sessionKey, list)
    }
    return m
  }, [scopedRecords])

  const summary = useMemo(() => {
    const planned = scopedSessions.filter((s) => s.planned)
    const taken = planned.filter((s) => s.taken)
    const extra = scopedSessions.filter((s) => !s.planned && s.taken)
    const c: Counts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: 0 }
    for (const r of scopedRecords) {
      c[r.status]++
      c.total++
    }
    return {
      planned: planned.length,
      taken: taken.length,
      missing: planned.filter((s) => !s.taken && !s.pending).length,
      pending: planned.filter((s) => s.pending).length,
      extra: extra.length,
      late: scopedSessions.filter((s) => s.enteredLate).length,
      counts: c,
    }
  }, [scopedSessions, scopedRecords])

  const visibleSessions = useMemo(() => {
    return scopedSessions.filter((s) => {
      if (sessionFilter === "missing" && (s.taken || s.pending)) return false
      if (sessionFilter === "taken" && !s.taken) return false
      if (sessionFilter === "absent" && s.counts.ABSENT === 0) return false
      if (sessionFilter === "late" && !s.enteredLate) return false
      if (!q) return true
      if ([s.title, s.subtitle, s.teacherName, s.room].join(" ").toLocaleLowerCase("tr").includes(q)) return true
      return (recordsBySession.get(s.key) ?? []).some((r) =>
        r.studentName.toLocaleLowerCase("tr").includes(q)
      )
    })
  }, [scopedSessions, sessionFilter, q, recordsBySession])

  const sessionsByDate = useMemo(() => {
    const m = new Map<string, Session[]>()
    for (const s of visibleSessions) {
      const list = m.get(s.date) ?? []
      list.push(s)
      m.set(s.date, list)
    }
    return [...m.entries()]
  }, [visibleSessions])

  const studentRows = useMemo(() => {
    const m = new Map<
      string,
      { id: string; name: string; grade: string; counts: Counts; rows: RecordRow[] }
    >()
    for (const r of scopedRecords) {
      const e =
        m.get(r.studentId) ??
        {
          id: r.studentId,
          name: r.studentName,
          grade: r.grade,
          counts: { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: 0 },
          rows: [],
        }
      e.counts[r.status]++
      e.counts.total++
      e.rows.push(r)
      m.set(r.studentId, e)
    }
    return [...m.values()]
      .filter((e) => !q || `${e.name} ${e.grade}`.toLocaleLowerCase("tr").includes(q))
      .sort(
        (a, b) =>
          b.counts.ABSENT - a.counts.ABSENT ||
          b.counts.LATE - a.counts.LATE ||
          a.name.localeCompare(b.name, "tr")
      )
  }, [scopedRecords, q])

  const teacherRows = useMemo(() => {
    const m = new Map<
      string,
      { key: string; name: string; planned: number; taken: number; missing: Session[]; late: number }
    >()
    for (const s of scopedSessions) {
      const key = s.teacherId ?? s.teacherName
      const e = m.get(key) ?? { key, name: s.teacherName, planned: 0, taken: 0, missing: [], late: 0 }
      if (s.planned) e.planned++
      if (s.taken) e.taken++
      else if (!s.pending) e.missing.push(s)
      if (s.enteredLate) e.late++
      m.set(key, e)
    }
    return [...m.values()]
      .filter((e) => !q || e.name.toLocaleLowerCase("tr").includes(q))
      .sort((a, b) => b.missing.length - a.missing.length || a.name.localeCompare(b.name, "tr"))
  }, [scopedSessions, q])

  const handleExport = async () => {
    setExporting(true)
    setExportError("")
    try {
      const params = new URLSearchParams({ date: exportDate, type: exportType })
      const res = await fetch(`/api/attendance/reports/export?${params}`, {
        headers: getAuthHeaders(),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "Excel indirilemedi")
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${exportType === "CLASS" ? "ders" : "etut"}-yoklamasi-${exportDate}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setExportOpen(false)
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Excel indirilemedi")
    } finally {
      setExporting(false)
    }
  }

  if (!permState.permissionsLoaded && !permState.isSuperAdmin) {
    return (
      <div className="flex justify-center gap-2 py-20 text-gray-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Yükleniyor...
      </div>
    )
  }
  if (!allowed) return null

  const presetList = presets(today)
  const activePreset = presetList.find((p) => p.from === dateFrom && p.to === dateTo)?.id

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
      {/* Başlık */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
            <ClipboardCheck className="h-6 w-6 text-blue-600" />
            Yoklamalar
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Geçmiş yoklamaları, alınmayan oturumları ve devamsızlıkları izleyin.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Yenile
          </Button>
          {canExport ? (
            <Button
              onClick={() => {
                setExportError("")
                setExportDate(dateTo)
                setExportType(kind === "CLASS" ? "CLASS" : "ETUT")
                setExportOpen(true)
              }}
            >
              <Download className="mr-2 h-4 w-4" />
              Excel indir
            </Button>
          ) : null}
        </div>
      </div>

      {/* Filtreler */}
      <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap gap-1.5">
          {presetList.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setDateFrom(p.from)
                setDateTo(p.to)
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                activePreset === p.id
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <label className="text-xs font-medium text-gray-600">
            Başlangıç
            <input
              type="date"
              value={dateFrom}
              max={today}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
            />
          </label>
          <label className="text-xs font-medium text-gray-600">
            Bitiş
            <input
              type="date"
              value={dateTo}
              max={today}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
            />
          </label>
          <label className="text-xs font-medium text-gray-600">
            Tür
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as KindFilter)}
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900"
            >
              {KIND_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-gray-600">
            Öğretmen
            <select
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900"
            >
              <option value="">Tüm öğretmenler</option>
              {(report?.teachers ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 text-xs font-medium text-gray-600 md:col-span-1">
            Ara
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Öğrenci, grup, öğretmen…"
                className="block w-full rounded-md border border-gray-300 py-1.5 pl-8 pr-2 text-sm text-gray-900"
              />
            </div>
          </label>
        </div>
        {dateFrom > dateTo ? (
          <p className="text-xs text-rose-600">Başlangıç tarihi bitişten sonra olamaz.</p>
        ) : null}
        {report?.holidays.length ? (
          <p className="text-xs text-gray-500">
            Tatil günleri planlanan oturumlardan düşüldü: {report.holidays.map((h) => h.name).join(", ")}
          </p>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      {/* Özet */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Planlanan oturum" value={summary.planned} />
        <StatCard
          label="Yoklama alınan"
          value={summary.taken}
          hint={`${pct(summary.taken, summary.planned)} tamamlandı`}
          tone="good"
        />
        <StatCard
          label="Alınmayan"
          value={summary.missing}
          tone={summary.missing ? "bad" : "default"}
          hint={
            [
              summary.pending ? `${summary.pending} oturum henüz bitmedi` : "",
              summary.extra ? `+${summary.extra} program dışı yoklama` : "",
            ]
              .filter(Boolean)
              .join(" · ") || undefined
          }
        />
        <StatCard
          label="Gelmedi"
          value={summary.counts.ABSENT}
          hint={`${summary.counts.total} yoklama kaydında`}
          tone={summary.counts.ABSENT ? "bad" : "default"}
        />
        <StatCard
          label="Geç / İzinli"
          value={`${summary.counts.LATE} / ${summary.counts.EXCUSED}`}
        />
        <StatCard
          label="Geç girilen yoklama"
          value={summary.late}
          hint="Bitişten 30 dk+ sonra"
          tone={summary.late ? "warn" : "default"}
        />
      </div>

      {/* Görünüm sekmeleri */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-gray-200 bg-white p-1">
          {(
            [
              ["sessions", "Oturumlar"],
              ["students", "Öğrenciler"],
              ["teachers", "Öğretmenler"],
            ] as [View, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                view === id ? "bg-blue-600 text-white" : "text-gray-700 hover:bg-gray-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {view === "sessions" ? (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "Tümü"],
                ["missing", `Alınmayanlar (${summary.missing})`],
                ["taken", "Alınanlar"],
                ["absent", "Gelmeyeni olan"],
                ["late", "Geç girilen"],
              ] as [SessionFilter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSessionFilter(id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  sessionFilter === id
                    ? "border-gray-900 bg-gray-900 text-white"
                    : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {loading && !report ? (
        <div className="flex justify-center gap-2 py-16 text-gray-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Yoklamalar yükleniyor…
        </div>
      ) : null}

      {/* OTURUMLAR */}
      {report && view === "sessions" ? (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
          {sessionsByDate.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-500">
              Bu filtrelere uyan oturum yok.
            </div>
          ) : null}
          {sessionsByDate.map(([date, list]) => {
            const dayMissing = list.filter((s) => !s.taken && !s.pending).length
            const d = new Date(`${date}T12:00:00`)
            const dow = d.getDay() === 0 ? 7 : d.getDay()
            return (
              <div key={date} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-4 py-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                    <CalendarDays className="h-4 w-4 text-gray-500" />
                    {trDate(date)} · {DAY_NAMES[dow]}
                  </div>
                  <div className="text-xs text-gray-500">
                    {list.length} oturum
                    {dayMissing ? (
                      <span className="ml-2 font-medium text-rose-600">{dayMissing} alınmadı</span>
                    ) : null}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-sm">
                    <thead>
                      <tr className="text-left text-xs text-gray-500">
                        <th className="w-6 px-2 py-2" />
                        <th className="px-2 py-2 font-medium">Saat</th>
                        <th className="px-2 py-2 font-medium">Oturum</th>
                        <th className="px-2 py-2 font-medium">Öğretmen</th>
                        <th className="px-2 py-2 font-medium">Yoklama</th>
                        <th className="px-2 py-2 font-medium">Durum</th>
                        <th className="px-2 py-2 font-medium">Giriş</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((s) => {
                        const isOpen = expanded === s.key
                        const rows = recordsBySession.get(s.key) ?? []
                        return (
                          <Fragment key={s.key}>
                            <tr
                              onClick={() => s.taken && setExpanded(isOpen ? null : s.key)}
                              className={`border-t border-gray-100 ${
                                s.taken
                                  ? "cursor-pointer hover:bg-gray-50"
                                  : s.pending
                                    ? ""
                                    : "bg-rose-50/40"
                              }`}
                            >
                              <td className="px-2 py-2 text-gray-400">
                                {s.taken ? (
                                  isOpen ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4" />
                                  )
                                ) : null}
                              </td>
                              <td className="whitespace-nowrap px-2 py-2 tabular-nums text-gray-700">
                                {s.startTime}–{s.endTime}
                              </td>
                              <td className="px-2 py-2">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${KIND_CLASS[s.kind]}`}
                                  >
                                    {KIND_LABEL[s.kind]}
                                  </span>
                                  <span className="font-medium text-gray-900">{s.title}</span>
                                </div>
                                <div className="mt-0.5 text-xs text-gray-500">
                                  {[s.subtitle, s.room].filter(Boolean).join(" · ")}
                                </div>
                              </td>
                              <td className="px-2 py-2 text-gray-700">{s.teacherName}</td>
                              <td className="px-2 py-2">
                                {s.taken ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                    <CheckCircle2 className="h-4 w-4" />
                                    Alındı{!s.planned ? " (program dışı)" : ""}
                                  </span>
                                ) : s.pending ? (
                                  <span className="text-xs text-gray-500">Bekliyor</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                                    <XCircle className="h-4 w-4" />
                                    Alınmadı
                                    {s.rosterCount != null ? (
                                      <span className="font-normal text-rose-600/80">
                                        · {s.rosterCount} öğrenci
                                      </span>
                                    ) : null}
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-2">
                                {s.taken ? <StatusPills counts={s.counts} /> : null}
                              </td>
                              <td className="whitespace-nowrap px-2 py-2 text-xs text-gray-500">
                                {s.enteredAt ? (
                                  <span
                                    className={s.enteredLate ? "inline-flex items-center gap-1 text-amber-700" : ""}
                                    title={
                                      s.updatedAt && s.updatedAt !== s.enteredAt
                                        ? `Son güncelleme: ${trTime(s.updatedAt)}`
                                        : undefined
                                    }
                                  >
                                    {s.enteredLate ? <AlertTriangle className="h-3.5 w-3.5" /> : null}
                                    {trTime(s.enteredAt)}
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                            {isOpen ? (
                              <tr className="bg-gray-50/60">
                                <td />
                                <td colSpan={6} className="px-2 pb-3 pt-1">
                                  <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                                    {[...rows]
                                      .sort(
                                        (a, b) =>
                                          (a.status === "PRESENT" ? 1 : 0) -
                                            (b.status === "PRESENT" ? 1 : 0) ||
                                          a.studentName.localeCompare(b.studentName, "tr")
                                      )
                                      .map((r) => (
                                        <div
                                          key={r.id}
                                          className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-2 py-1"
                                        >
                                          <span className="truncate text-xs text-gray-800">
                                            {r.studentName}
                                            <span className="ml-1 text-gray-400">{r.grade}</span>
                                          </span>
                                          <span
                                            className={`ml-2 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_CLASS[r.status]}`}
                                          >
                                            {STATUS_LABEL[r.status]}
                                          </span>
                                        </div>
                                      ))}
                                  </div>
                                </td>
                              </tr>
                            ) : null}
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
        </div>
      ) : null}

      {/* ÖĞRENCİLER */}
      {report && view === "students" ? (
        <div className={`overflow-hidden rounded-xl border border-gray-200 bg-white ${loading ? "opacity-60" : ""}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-gray-50">
                <tr className="text-left text-xs text-gray-500">
                  <th className="w-6 px-2 py-2" />
                  <th className="px-2 py-2 font-medium">Öğrenci</th>
                  <th className="px-2 py-2 font-medium">Sınıf</th>
                  <th className="px-2 py-2 text-right font-medium">Yoklama</th>
                  <th className="px-2 py-2 text-right font-medium">Geldi</th>
                  <th className="px-2 py-2 text-right font-medium">Gelmedi</th>
                  <th className="px-2 py-2 text-right font-medium">Geç</th>
                  <th className="px-2 py-2 text-right font-medium">İzinli</th>
                  <th className="px-2 py-2 text-right font-medium">Gelmeme</th>
                </tr>
              </thead>
              <tbody>
                {studentRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-sm text-gray-500">
                      Kayıt yok.
                    </td>
                  </tr>
                ) : null}
                {studentRows.map((st) => {
                  const isOpen = expanded === st.id
                  const problems = st.rows.filter((r) => r.status !== "PRESENT")
                  return (
                    <Fragment key={st.id}>
                      <tr
                        onClick={() => setExpanded(isOpen ? null : st.id)}
                        className="cursor-pointer border-t border-gray-100 hover:bg-gray-50"
                      >
                        <td className="px-2 py-2 text-gray-400">
                          {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </td>
                        <td className="px-2 py-2 font-medium text-gray-900">{st.name}</td>
                        <td className="px-2 py-2 text-gray-600">{st.grade}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{st.counts.total}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-emerald-700">{st.counts.PRESENT}</td>
                        <td
                          className={`px-2 py-2 text-right tabular-nums ${
                            st.counts.ABSENT ? "font-semibold text-rose-700" : "text-gray-400"
                          }`}
                        >
                          {st.counts.ABSENT}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-amber-700">{st.counts.LATE || ""}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-sky-700">{st.counts.EXCUSED || ""}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-gray-700">
                          {pct(st.counts.ABSENT, st.counts.total)}
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="bg-gray-50/60">
                          <td />
                          <td colSpan={8} className="px-2 pb-3 pt-1">
                            {(problems.length ? problems : st.rows).map((r) => (
                              <div key={r.id} className="flex flex-wrap items-center gap-2 py-0.5 text-xs text-gray-700">
                                <span className="tabular-nums text-gray-500">
                                  {trDate(r.date)} {r.startTime}
                                </span>
                                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${KIND_CLASS[r.kind]}`}>
                                  {KIND_LABEL[r.kind]}
                                </span>
                                <span className="font-medium">{r.sessionTitle}</span>
                                <span className="text-gray-500">{r.teacherName}</span>
                                <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_CLASS[r.status]}`}>
                                  {STATUS_LABEL[r.status]}
                                </span>
                                {r.note ? <span className="italic text-gray-500">“{r.note}”</span> : null}
                              </div>
                            ))}
                            {!problems.length ? (
                              <div className="pt-1 text-xs text-emerald-700">Bu aralıkta devamsızlığı yok.</div>
                            ) : null}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* ÖĞRETMENLER */}
      {report && view === "teachers" ? (
        <div className={`overflow-hidden rounded-xl border border-gray-200 bg-white ${loading ? "opacity-60" : ""}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-gray-50">
                <tr className="text-left text-xs text-gray-500">
                  <th className="w-6 px-2 py-2" />
                  <th className="px-2 py-2 font-medium">Öğretmen</th>
                  <th className="px-2 py-2 text-right font-medium">Planlanan</th>
                  <th className="px-2 py-2 text-right font-medium">Alınan</th>
                  <th className="px-2 py-2 text-right font-medium">Alınmayan</th>
                  <th className="px-2 py-2 text-right font-medium">Geç girilen</th>
                  <th className="px-2 py-2 font-medium">Tamamlama</th>
                </tr>
              </thead>
              <tbody>
                {teacherRows.map((t) => {
                  const isOpen = expanded === `t:${t.key}`
                  const ratio = t.planned ? Math.min(1, t.taken / t.planned) : 1
                  return (
                    <Fragment key={t.key}>
                      <tr
                        onClick={() => t.missing.length && setExpanded(isOpen ? null : `t:${t.key}`)}
                        className={`border-t border-gray-100 ${t.missing.length ? "cursor-pointer hover:bg-gray-50" : ""}`}
                      >
                        <td className="px-2 py-2 text-gray-400">
                          {t.missing.length ? (
                            isOpen ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )
                          ) : null}
                        </td>
                        <td className="px-2 py-2 font-medium text-gray-900">{t.name}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{t.planned}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-emerald-700">{t.taken}</td>
                        <td
                          className={`px-2 py-2 text-right tabular-nums ${
                            t.missing.length ? "font-semibold text-rose-700" : "text-gray-400"
                          }`}
                        >
                          {t.missing.length}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-amber-700">{t.late || ""}</td>
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-28 overflow-hidden rounded-full bg-gray-100">
                              <div
                                className={`h-full ${ratio >= 0.9 ? "bg-emerald-500" : ratio >= 0.5 ? "bg-amber-500" : "bg-rose-500"}`}
                                style={{ width: `${Math.round(ratio * 100)}%` }}
                              />
                            </div>
                            <span className="text-xs tabular-nums text-gray-600">{pct(t.taken, t.planned)}</span>
                          </div>
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="bg-gray-50/60">
                          <td />
                          <td colSpan={6} className="px-2 pb-3 pt-1">
                            <div className="mb-1 text-xs font-medium text-rose-700">Yoklaması alınmayan oturumlar</div>
                            {t.missing.map((s) => (
                              <div key={s.key} className="flex flex-wrap gap-2 py-0.5 text-xs text-gray-700">
                                <span className="tabular-nums text-gray-500">
                                  {trDate(s.date)} {s.startTime}–{s.endTime}
                                </span>
                                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${KIND_CLASS[s.kind]}`}>
                                  {KIND_LABEL[s.kind]}
                                </span>
                                <span className="font-medium">{s.title}</span>
                                <span className="text-gray-500">{s.subtitle}</span>
                              </div>
                            ))}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <p className="text-xs text-gray-400">
        Planlanan oturumlar bugünkü ders/ÖÇG/kulüp programından hesaplanır. Program sonradan
        değiştirildiyse geçmiş günlerde küçük farklar görülebilir.
      </p>
      <Dialog open={exportOpen} onOpenChange={(o) => !exporting && setExportOpen(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Yoklama listesi indir</DialogTitle>
            <DialogDescription>
              Seçtiğiniz günün her {exportType === "CLASS" ? "dersi" : "ÖÇG ve kulübü"} ayrı sütunda; altında öğrenciler ve
              yoklama durumları.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-sm font-medium text-gray-700">Program</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["ETUT", "Etüt (ÖÇG + kulüp)"],
                    ["CLASS", "Ders programı"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setExportType(id)}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                      exportType === id
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-gray-200 text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="export-date" className="text-sm font-medium text-gray-700">
                Gün
              </label>
              <input
                id="export-date"
                type="date"
                value={exportDate}
                max={today}
                onChange={(e) => setExportDate(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
              {exportDate ? (
                <div className="text-xs text-gray-500">
                  {new Date(`${exportDate}T12:00:00`).toLocaleDateString("tr-TR", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </div>
              ) : null}
            </div>
            {exportError ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{exportError}</div> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExportOpen(false)} disabled={exporting}>
              Vazgeç
            </Button>
            <Button onClick={() => void handleExport()} disabled={exporting || !exportDate || exportDate > today}>
              {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Excel indir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
