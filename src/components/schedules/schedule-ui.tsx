"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ChevronDown, Loader2, Search, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { scheduleInstructorDeptLabel } from "@/lib/staff-counseling"

/** Ders programı ekranlarında etkinlik türlerinin ortak renkleri. */
export type ScheduleKind = "class" | "club" | "study" | "deneme" | "conflict"

export const KIND_UI: Record<ScheduleKind, { label: string; dot: string; cell: string; hover: string }> = {
  class: {
    label: "Ders",
    dot: "bg-indigo-400",
    cell: "bg-indigo-50 ring-1 ring-inset ring-indigo-200 text-indigo-950",
    hover: "hover:bg-indigo-100",
  },
  club: {
    label: "Kulüp",
    dot: "bg-amber-400",
    cell: "bg-amber-50 ring-1 ring-inset ring-amber-200 text-amber-950",
    hover: "hover:bg-amber-100",
  },
  study: {
    label: "ÖÇG",
    dot: "bg-violet-400",
    cell: "bg-violet-50 ring-1 ring-inset ring-violet-200 text-violet-950",
    hover: "hover:bg-violet-100",
  },
  deneme: {
    label: "Deneme",
    dot: "bg-sky-400",
    cell: "bg-sky-50 ring-1 ring-inset ring-sky-200 text-sky-950",
    hover: "hover:bg-sky-100",
  },
  conflict: {
    label: "Çakışma",
    dot: "bg-rose-500",
    cell: "bg-rose-50 ring-1 ring-inset ring-rose-400 text-rose-950",
    hover: "hover:bg-rose-100",
  },
}

export function KindLegend({ kinds }: { kinds: ScheduleKind[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
      {kinds.map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className={cn("h-2.5 w-2.5 rounded-sm", KIND_UI[k].dot)} />
          {KIND_UI[k].label}
        </span>
      ))}
    </div>
  )
}

export function normalizeSearch(text: string): string {
  return text.trim().toLocaleLowerCase("tr-TR")
}

export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T
  onChange: (value: T) => void
  options: ReadonlyArray<{ id: T; label: string; icon?: ReactNode; count?: number }>
  label: string
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex max-w-full items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-xl bg-gray-100 p-1", className)}
    >
      {options.map((o) => {
        const active = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.id)}
            className={cn(
              "inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
              active ? "bg-white text-indigo-700 shadow-sm" : "text-gray-600 hover:text-gray-900"
            )}
          >
            {o.icon}
            {o.label}
            {o.count !== undefined && (
              <span
                className={cn(
                  "rounded-full px-1.5 text-[10px] leading-4",
                  active ? "bg-indigo-100 text-indigo-700" : "bg-gray-200 text-gray-600"
                )}
              >
                {o.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function FilterChip({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  title?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
        active
          ? "border-indigo-300 bg-indigo-50 text-indigo-800"
          : "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900"
      )}
    >
      {children}
    </button>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  className?: string
}) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        className="h-9 w-full rounded-lg border border-gray-200 bg-white pl-9 pr-8 text-sm text-gray-900 placeholder:text-gray-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Aramayı temizle"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

/** Dışına tıklayınca ve Esc ile kapanan menü. */
export function ActionMenu({
  label,
  icon,
  children,
}: {
  label: string
  icon?: ReactNode
  /** Menü öğeleri; kapatmak için close çağrılır. */
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        {icon}
        {label}
        <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 z-40 mt-1 w-64 max-w-[85vw] rounded-xl border border-gray-200 bg-white p-1 shadow-lg sm:left-auto sm:right-0"
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function MenuItem({
  icon,
  title,
  hint,
  onClick,
}: {
  icon: ReactNode
  title: string
  hint?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none"
    >
      <span className="mt-0.5 shrink-0 text-gray-500">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-gray-900">{title}</span>
        {hint && <span className="block text-xs text-gray-500">{hint}</span>}
      </span>
    </button>
  )
}

export function LoadingState({ label = "Yükleniyor…" }: { label?: string }) {
  return (
    <div className="flex h-full items-center justify-center gap-2 py-16 text-sm text-gray-500">
      <Loader2 className="h-5 w-5 animate-spin" />
      {label}
    </div>
  )
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-4 py-10 text-center">
      <p className="text-sm font-medium text-gray-700">{title}</p>
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  )
}

export type PickerTeacher = {
  id: string
  firstName: string
  lastName: string
  subject?: string | null
  department?: string | null
}

function teacherMeta(t: PickerTeacher): string {
  if (t.department && t.department !== "OGRETMEN") return scheduleInstructorDeptLabel(t.department)
  return t.subject ?? ""
}

/** Ad veya branşla aranabilen öğretmen seçimi. */
export function TeacherPicker({
  teachers,
  value,
  onChange,
  emptyLabel = "Öğretmen seçin",
  allowClear = false,
  autoFocus = false,
}: {
  teachers: PickerTeacher[]
  value: string
  onChange: (id: string) => void
  emptyLabel?: string
  allowClear?: boolean
  autoFocus?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const selected = teachers.find((t) => t.id === value) ?? null

  // Sonradan eklenen satırlarda da odaklansın (yalnızca ilk mount'ta)
  useEffect(() => {
    if (autoFocus) triggerRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const matches = useMemo(() => {
    const q = normalizeSearch(query)
    if (!q) return teachers
    return teachers.filter((t) =>
      `${t.firstName} ${t.lastName} ${teacherMeta(t)}`.toLocaleLowerCase("tr-TR").includes(q)
    )
  }, [teachers, query])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [open])

  const pick = (id: string) => {
    onChange(id)
    setOpen(false)
    setQuery("")
    triggerRef.current?.focus()
  }

  useEffect(() => {
    listRef.current?.querySelector("[data-active=true]")?.scrollIntoView({ block: "nearest" })
  }, [active, open])

  return (
    <div
      ref={ref}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation()
          e.nativeEvent.stopImmediatePropagation()
          setOpen(false)
          triggerRef.current?.focus()
        } else if (!open) {
          // Kapalıyken doğrudan isim yazmaya başlanabilir
          if (e.key === "ArrowDown" || (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey)) {
            e.preventDefault()
            setQuery(e.key === "ArrowDown" ? "" : e.key)
            setActive(0)
            setOpen(true)
          }
        } else if (e.key === "ArrowDown") {
          e.preventDefault()
          setActive((i) => Math.min(i + 1, matches.length - 1))
        } else if (e.key === "ArrowUp") {
          e.preventDefault()
          setActive((i) => Math.max(i - 1, 0))
        } else if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
          e.preventDefault()
          if (!e.ctrlKey && !e.metaKey && matches[active]) pick(matches[active].id)
        } else if (e.key === "Tab") {
          setOpen(false)
        }
      }}
    >
      <button
        ref={triggerRef}
        autoFocus={autoFocus}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setQuery("")
          setActive(0)
          setOpen((v) => !v)
        }}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-left text-sm hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
      >
        <span className={cn("min-w-0 flex-1 truncate", selected ? "text-gray-900" : "text-gray-500")}>
          {selected ? `${selected.firstName} ${selected.lastName}` : emptyLabel}
          {selected && teacherMeta(selected) ? (
            <span className="ml-1.5 text-xs text-gray-500">{teacherMeta(selected)}</span>
          ) : null}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" />
      </button>
      {open && (
        <div className="absolute inset-x-0 z-30 mt-1 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
          <input
            autoFocus
            onFocus={(e) => e.currentTarget.setSelectionRange(query.length, query.length)}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            placeholder="Ad veya branş ara…"
            aria-label="Öğretmen ara"
            className="mb-1 h-9 w-full rounded-md border border-gray-200 px-3 text-sm focus:border-indigo-400 focus:outline-none"
          />
          <div ref={listRef} role="listbox" className="max-h-56 overflow-y-auto">
            {allowClear && !query && (
              <button
                type="button"
                role="option"
                aria-selected={!value}
                onClick={() => pick("")}
                className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-50"
              >
                {emptyLabel}
              </button>
            )}
            {matches.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-gray-500">Öğretmen bulunamadı</p>
            ) : (
              matches.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  role="option"
                  aria-selected={t.id === value}
                  data-active={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(t.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm",
                    t.id === value && "text-indigo-800",
                    i === active && "bg-indigo-50"
                  )}
                >
                  <span className="truncate font-medium text-gray-900">
                    {t.firstName} {t.lastName}
                  </span>
                  <span className="shrink-0 text-xs text-gray-500">{teacherMeta(t)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
