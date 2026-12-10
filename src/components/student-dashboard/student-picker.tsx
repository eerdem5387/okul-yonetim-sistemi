"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Search, Users, X } from "lucide-react"
import { cn } from "@/lib/utils"

export type PickerStudent = { id: string; firstName: string; lastName: string; grade: string; className: string | null }

const RECENT_KEY = "student_dashboard_recent"

export function readRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[]
  } catch {
    return []
  }
}

export function pushRecent(id: string) {
  const next = [id, ...readRecent().filter((x) => x !== id)].slice(0, 6)
  localStorage.setItem(RECENT_KEY, JSON.stringify(next))
}

async function fetchStudents(params: Record<string, string>): Promise<PickerStudent[]> {
  const r = await fetch(`/api/student-dashboard/students?${new URLSearchParams(params)}`)
  if (!r.ok) return []
  return ((await r.json()).students ?? []) as PickerStudent[]
}

/** Öğrenci seçici: ad ile arama, şube filtresi ve son bakılan öğrenciler. */
export function StudentPicker({ selectedId, onSelect }: { selectedId: string | null; onSelect: (s: PickerStudent) => void }) {
  const [q, setQ] = useState("")
  const [classId, setClassId] = useState("")
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([])
  const [results, setResults] = useState<PickerStudent[]>([])
  const [recent, setRecent] = useState<PickerStudent[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch("/api/classes")
      .then((r) => (r.ok ? r.json() : { classes: [] }))
      .then((d) => setClasses((d.classes ?? []).map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }))))
      .catch(() => undefined)
    const ids = readRecent()
    if (ids.length) {
      fetchStudents({ ids: ids.join(",") }).then((list) =>
        setRecent(ids.map((id) => list.find((s) => s.id === id)).filter((s): s is PickerStudent => Boolean(s)))
      )
    }
  }, [])

  useEffect(() => {
    if (!q.trim() && !classId) {
      setResults([])
      return
    }
    setLoading(true)
    const t = setTimeout(() => {
      fetchStudents({ ...(q.trim() ? { q: q.trim() } : {}), ...(classId ? { classId } : {}) })
        .then(setResults)
        .finally(() => setLoading(false))
    }, 250)
    return () => clearTimeout(t)
  }, [q, classId])

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [])

  const choose = (s: PickerStudent) => {
    pushRecent(s.id)
    setRecent((r) => [s, ...r.filter((x) => x.id !== s.id)].slice(0, 6))
    setOpen(false)
    setQ("")
    onSelect(s)
  }

  const showList = open && (q.trim() || classId)

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row" ref={box}>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            placeholder="Öğrenci adı ile ara…"
            aria-label="Öğrenci ara"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm outline-none ring-slate-900/10 focus:border-slate-400 focus:ring-4"
          />
          {loading ? (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />
          ) : q ? (
            <button type="button" aria-label="Aramayı temizle" onClick={() => setQ("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          ) : null}
          {showList && (
            <ul className="absolute z-30 mt-2 max-h-80 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl" role="listbox">
              {results.length === 0 && !loading ? (
                <li className="px-3 py-6 text-center text-sm text-slate-500">Öğrenci bulunamadı</li>
              ) : (
                results.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={s.id === selectedId}
                      onClick={() => choose(s)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50",
                        s.id === selectedId && "bg-slate-100"
                      )}
                    >
                      <span className="font-medium text-slate-900">
                        {s.firstName} {s.lastName}
                      </span>
                      <span className="text-xs text-slate-500">{s.className ?? `${s.grade}. sınıf`}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
        <label className="relative sm:w-52">
          <span className="sr-only">Şube</span>
          <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value)
              setOpen(true)
            }}
            className="h-11 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-slate-400"
          >
            <option value="">Tüm şubeler</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {recent.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Son bakılanlar:</span>
          {recent.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => choose(s)}
              className={cn(
                "rounded-full border px-2.5 py-1 font-medium",
                s.id === selectedId ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              )}
            >
              {s.firstName} {s.lastName}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
