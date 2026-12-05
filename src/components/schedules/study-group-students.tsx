"use client"

import { useMemo, useRef, useState } from "react"
import { ChevronDown, Loader2, UserPlus, Users, X } from "lucide-react"
import { notify } from "@/lib/notify"
import { normalizeSearch } from "@/components/schedules/schedule-ui"
import { parseStudentGradeLevel } from "@/lib/student-grade-level"

type Student = { id: string; firstName: string; lastName: string; grade: string }
type Option =
  | { key: string; type: "class"; grade: string; ids: string[] }
  | { key: string; type: "student"; student: Student }

/** Grup kartından, pencere açmadan öğrenci veya tüm sınıf ekleme/çıkarma. */
export function StudyGroupStudents({
  groupId,
  gradeLevels,
  members,
  students,
  onChanged,
}: {
  groupId: string
  gradeLevels: number[]
  members: Student[]
  students: Student[]
  onChanged: () => Promise<void>
}) {
  const [query, setQuery] = useState("")
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const memberIds = useMemo(() => new Set(members.map((m) => m.id)), [members])

  const options = useMemo<Option[]>(() => {
    const q = normalizeSearch(query)
    if (!q) return []
    const compact = q.replace(/[\s\-/]/g, "")
    const free = students.filter((s) => !memberIds.has(s.id))
    const inLevel = (s: Student) => gradeLevels.includes(parseStudentGradeLevel(s.grade) ?? -1)

    const byClass = new Map<string, string[]>()
    for (const s of free) byClass.set(s.grade, [...(byClass.get(s.grade) ?? []), s.id])
    const classes: Option[] = [...byClass]
      .filter(([grade]) => grade.toLocaleLowerCase("tr-TR").replace(/[\s\-/]/g, "").startsWith(compact))
      .sort(([a], [b]) => a.localeCompare(b, "tr", { numeric: true }))
      .slice(0, 4)
      .map(([grade, ids]) => ({ key: `class:${grade}`, type: "class", grade, ids }))

    const people: Option[] = free
      .filter((s) => `${s.firstName} ${s.lastName} ${s.grade}`.toLocaleLowerCase("tr-TR").includes(q))
      // Grubun düzeyindeki öğrenciler önce
      .sort(
        (a, b) =>
          Number(inLevel(b)) - Number(inLevel(a)) ||
          `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "tr")
      )
      .slice(0, 8)
      .map((student) => ({ key: student.id, type: "student", student }))
    return [...classes, ...people]
  }, [query, students, memberIds, gradeLevels])

  const save = async (change: (ids: string[]) => string[]) => {
    setBusy(true)
    try {
      // Başkasının aynı anda yaptığı değişiklik ezilmesin diye güncel listeyle birleştir
      const fresh = await fetch(`/api/study-groups/${groupId}`, { cache: "no-store" })
      const current = await fresh.json().catch(() => ({}))
      if (!fresh.ok || !Array.isArray(current.group?.students)) {
        notify(current.error || "Grup bilgisi alınamadı")
        return
      }
      const ids: string[] = current.group.students.map((m: { student: Student }) => m.student.id)
      const res = await fetch(`/api/study-groups/${groupId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentIds: change(ids) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(data.error || "Öğrenci listesi kaydedilemedi")
        return
      }
      setQuery("")
      setActive(0)
      await onChanged()
    } catch {
      notify("Öğrenci listesi kaydedilemedi")
    } finally {
      setBusy(false)
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
    }
  }

  const add = (o: Option) => {
    const ids = o.type === "class" ? o.ids : [o.student.id]
    if (o.type === "class" && !confirm(`${o.grade} sınıfından ${ids.length} öğrenci gruba eklensin mi?`)) return
    void save((current) => [...new Set([...current, ...ids])])
  }

  return (
    <div className="mt-2 space-y-1.5">
      <details className="group/students text-xs text-gray-600">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg py-1.5 font-medium text-gray-700 hover:text-gray-900 [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-gray-400" />
            Öğrenciler
            <span className="rounded-full bg-gray-100 px-1.5 text-[11px] text-gray-600">{members.length}</span>
          </span>
          {members.length > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-normal text-gray-500">
              <span className="group-open/students:hidden">Listeyi göster</span>
              <span className="hidden group-open/students:inline">Gizle</span>
              <ChevronDown className="h-3.5 w-3.5 transition group-open/students:rotate-180" />
            </span>
          )}
        </summary>
        <ul className="mt-1 max-h-44 overflow-y-auto">
          {members.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 rounded px-1 hover:bg-gray-50">
              <span className="min-w-0 truncate">
                {m.firstName} {m.lastName} <span className="text-gray-500">{m.grade}</span>
              </span>
              <button
                type="button"
                disabled={busy}
                aria-label={`${m.firstName} ${m.lastName} adlı öğrenciyi çıkar`}
                title="Gruptan çıkar"
                className="shrink-0 rounded p-1.5 text-gray-500 hover:text-rose-600"
                onClick={() => {
                  if (confirm(`${m.firstName} ${m.lastName} gruptan çıkarılsın mı?`)) {
                    void save((ids) => ids.filter((id) => id !== m.id))
                  }
                }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </details>

      <div className="relative pb-0.5">
        {busy ? (
          <Loader2 className="absolute left-2.5 top-2.5 h-4 w-4 animate-spin text-gray-500" />
        ) : (
          <UserPlus className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
        )}
        <input
          ref={inputRef}
          value={query}
          disabled={busy}
          autoComplete="off"
          placeholder="Öğrenci adı veya sınıf yaz, Enter"
          aria-label="Gruba öğrenci ekle"
          className="h-9 w-full rounded-lg border border-gray-200 pl-8 pr-2 text-xs focus:border-indigo-400 focus:outline-none"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && options.length > 0) {
              e.preventDefault()
              setActive((i) => Math.min(i + 1, options.length - 1))
            } else if (e.key === "ArrowUp") {
              e.preventDefault()
              setActive((i) => Math.max(i - 1, 0))
            } else if (e.key === "Enter" && options[active]) {
              e.preventDefault()
              add(options[active])
            } else if (e.key === "Escape") {
              setQuery("")
            }
          }}
        />
        {focused && query.trim() && (
          <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
            {options.length === 0 ? (
              <p className="px-2 py-3 text-center text-xs text-gray-500">Eklenebilecek öğrenci bulunamadı</p>
            ) : (
              options.map((o, i) => (
                <button
                  key={o.key}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => add(o)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-xs ${
                    i === active ? "bg-indigo-50" : ""
                  }`}
                >
                  {o.type === "class" ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-800">
                        <Users className="h-3.5 w-3.5" />
                        {o.grade} sınıfının tamamı
                      </span>
                      <span className="text-gray-500">{o.ids.length} öğrenci</span>
                    </>
                  ) : (
                    <>
                      <span className="truncate font-medium text-gray-900">
                        {o.student.firstName} {o.student.lastName}
                      </span>
                      <span className="shrink-0 text-gray-500">{o.student.grade}</span>
                    </>
                  )}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
