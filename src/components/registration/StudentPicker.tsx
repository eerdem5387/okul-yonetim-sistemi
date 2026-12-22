"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import { Search, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { parseStudentGradeLevel } from "@/lib/student-grade-level"
import { matchStudents } from "@/lib/students/match"
import { cn } from "@/lib/utils"

type PickerStudent = { id: string; firstName: string; lastName: string; tcNumber: string; grade: string }

const MAX_RESULTS = 50

/**
 * Öğrenci arama ve seçme alanı. Tıklayınca liste açılır; ad, soyad ya da TC ile aranır, sınıfa göre
 * daraltılır. Yukarı/aşağı ok, Enter ve Esc ile fare kullanmadan seçilebilir.
 */
export function StudentPicker<T extends PickerStudent>({
  id,
  students,
  onSelect,
  loading = false,
  autoFocus = false,
}: {
  id: string
  students: T[]
  onSelect: (student: T) => void
  loading?: boolean
  autoFocus?: boolean
}) {
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState("")
  const [grade, setGrade] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const grades = useMemo(
    () => [...new Set(students.map((s) => parseStudentGradeLevel(s.grade)).filter((g): g is number => g != null))].sort((a, b) => a - b),
    [students]
  )
  const matches = useMemo(() => {
    const inGrade = grade == null ? students : students.filter((s) => parseStudentGradeLevel(s.grade) === grade)
    return [...matchStudents(inGrade, query)].sort((a, b) =>
      `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "tr")
    )
  }, [students, grade, query])
  const shown = matches.slice(0, MAX_RESULTS)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [open])

  useEffect(() => {
    if (open) listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" })
  }, [active, open])

  const choose = (student: T) => {
    onSelect(student)
    setQuery("")
    setActive(0)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (!open) setOpen(true)
      else if (shown.length) setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (open && shown[active]) choose(shown[active])
    } else if (e.key === "Escape" && open) {
      e.preventDefault()
      setOpen(false)
    } else if (e.key === "Tab") {
      setOpen(false)
    }
  }

  const pickGrade = (g: number | null) => {
    setGrade(g)
    setActive(0)
    setOpen(true)
    inputRef.current?.focus()
  }

  return (
    <div ref={rootRef} className="space-y-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sınıfa göre daralt">
        {[null, ...grades].map((g) => (
          <button
            key={g ?? "tumu"}
            type="button"
            aria-pressed={grade === g}
            onClick={() => pickGrade(g)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              grade === g ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 bg-white text-gray-600 hover:border-blue-300 hover:text-blue-700"
            )}
          >
            {g == null ? "Tüm sınıflar" : `${g}. Sınıf`}
          </button>
        ))}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
        {/* globals.css input dolgusunu ezdiği için ! gerekli; aksi halde simge yazının üstüne biner */}
        <Input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${listId}-${shown[active].id}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="Ad, soyad veya TC ile ara"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="!pl-11 !pr-11"
        />
        {query && (
          <button
            type="button"
            aria-label="Aramayı temizle"
            onClick={() => {
              setQuery("")
              setActive(0)
              inputRef.current?.focus()
            }}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        {open && (
          <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
            {loading ? (
              <p className="p-4 text-sm text-gray-500">Öğrenciler yükleniyor…</p>
            ) : !shown.length ? (
              <p className="p-4 text-sm text-gray-500">
                {grade == null ? "Eşleşen öğrenci yok." : `${grade}. sınıfta eşleşen öğrenci yok.`}
              </p>
            ) : (
              <>
                <ul ref={listRef} id={listId} role="listbox" aria-label="Öğrenciler" className="max-h-72 overflow-y-auto py-1">
                  {shown.map((s, i) => (
                    <li
                      key={s.id}
                      id={`${listId}-${s.id}`}
                      role="option"
                      aria-selected={i === active}
                      onMouseMove={() => i !== active && setActive(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(s)}
                      className={cn("flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5", i === active && "bg-blue-50")}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-gray-900">
                          {s.firstName} {s.lastName}
                        </span>
                        <span className="block text-xs tabular-nums text-gray-500">TC {s.tcNumber}</span>
                      </span>
                      <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">{s.grade}</span>
                    </li>
                  ))}
                </ul>
                <p className="border-t px-4 py-2 text-xs text-gray-500">
                  {matches.length > MAX_RESULTS ? `${matches.length} öğrenciden ilk ${MAX_RESULTS} tanesi. Daraltmak için yazmaya devam edin.` : `${matches.length} öğrenci`}
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
