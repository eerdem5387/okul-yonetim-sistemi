"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  ChefHat,
  ChevronRight,
  Clock,
  GraduationCap,
  Lightbulb,
  Loader2,
  MapPin,
  Music,
  Palette,
  Search,
  Swords,
  Trophy,
  X,
} from "lucide-react"
import { canCreateActivityEvents, fetchPermissionsMe } from "@/lib/permissions/client"
import type { ActivityMainType } from "@/lib/activity-types-config"
import {
  ACTIVITY_TYPE_GROUP_LABELS,
  activityTypeHref,
  getActivityTypeOptions,
  matchesActivityType,
  readRecentActivityTypes,
  rememberActivityType,
  type ActivityTypeGroup,
  type ActivityTypeOption,
} from "@/lib/activity-type-catalog"

export interface FaaliyetEklePageProps {
  fallbackRedirect?: string
  /** Geri linki (dashboard / liste) */
  backHref?: string
  /** Geri link metni */
  backLabel?: string
  /** Sertifika form rotası öneki; örn. /faaliyet-yonetimi/yeni */
  certificateWizardBasePath?: string
}

export const MAIN_TYPE_ICONS: Record<ActivityMainType, React.ElementType> = {
  EGITIM: GraduationCap,
  GEZI: MapPin,
  GORSEL_SANATLAR: Palette,
  MUZIK: Music,
  GASTRONOMI: ChefHat,
  PROJE: Lightbulb,
  SPOR: Trophy,
  TURNUVA: Swords,
}

export const MAIN_TYPE_ICON_STYLES: Record<ActivityMainType, string> = {
  EGITIM: "bg-indigo-50 text-indigo-600 ring-indigo-100",
  GEZI: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  GORSEL_SANATLAR: "bg-pink-50 text-pink-600 ring-pink-100",
  MUZIK: "bg-purple-50 text-purple-600 ring-purple-100",
  GASTRONOMI: "bg-rose-50 text-rose-600 ring-rose-100",
  PROJE: "bg-amber-50 text-amber-600 ring-amber-100",
  SPOR: "bg-orange-50 text-orange-600 ring-orange-100",
  TURNUVA: "bg-cyan-50 text-cyan-600 ring-cyan-100",
}

const GROUP_ORDER: ActivityTypeGroup[] = ["yillik", "etkinlik", "egitim"]

export function FaaliyetEklePage({
  fallbackRedirect,
  backHref,
  backLabel,
  certificateWizardBasePath = "/faaliyet-yonetimi/yeni",
}: FaaliyetEklePageProps) {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [hasAccess, setHasAccess] = useState(false)
  const [resolvedBackHref, setResolvedBackHref] = useState(backHref ?? "/faaliyet-yonetimi")
  const [resolvedBackLabel, setResolvedBackLabel] = useState(backLabel ?? "Faaliyet Yönetimi")
  const [resolvedFallback, setResolvedFallback] = useState(fallbackRedirect ?? "/")
  const [query, setQuery] = useState("")
  const [recentKeys, setRecentKeys] = useState<string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)

  const options = useMemo(() => getActivityTypeOptions(), [])

  useEffect(() => {
    const role = typeof window !== "undefined" ? localStorage.getItem("auth_role") : null
    const isTeacher = role === "teacher"
    setResolvedBackHref(backHref ?? (isTeacher ? "/ogretmen/faaliyet-yonetimi" : "/faaliyet-yonetimi"))
    setResolvedBackLabel(backLabel ?? "Faaliyet Yönetimi")
    setResolvedFallback(fallbackRedirect ?? (isTeacher ? "/ogretmen" : "/"))
    setRecentKeys(readRecentActivityTypes())

    fetchPermissionsMe()
      .then((me) => setHasAccess(!!me && canCreateActivityEvents(me)))
      .catch(() => setHasAccess(false))
      .finally(() => setReady(true))
  }, [backHref, backLabel, fallbackRedirect])

  useEffect(() => {
    if (ready && !hasAccess) router.push(resolvedFallback)
  }, [ready, hasAccess, resolvedFallback, router])

  useEffect(() => {
    if (ready && hasAccess) searchRef.current?.focus()
  }, [ready, hasAccess])

  const filtered = useMemo(() => options.filter((o) => matchesActivityType(o, query)), [options, query])
  const recent = useMemo(
    () => recentKeys.map((k) => options.find((o) => o.key === k)).filter((o): o is ActivityTypeOption => !!o),
    [recentKeys, options]
  )

  const open = (o: ActivityTypeOption) => {
    rememberActivityType(o.key)
    router.push(activityTypeHref(o, certificateWizardBasePath))
  }

  if (!ready) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-slate-300" />
      </div>
    )
  }

  if (!hasAccess) return null

  const searching = query.trim().length > 0

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <Link
        href={resolvedBackHref}
        className="-ml-1 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        {resolvedBackLabel}
      </Link>

      <header className="mt-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Yeni faaliyet</h1>
        <p className="mt-1 text-sm text-slate-500">
          Faaliyet türünü seçin; form, müfredat ve sertifika buna göre hazırlanır.
        </p>
      </header>

      <div className="relative mt-6">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && filtered.length === 1) open(filtered[0])
            if (e.key === "Escape") setQuery("")
          }}
          placeholder="Ara: Koro, Gezi, Turnuva, Arduino…"
          aria-label="Faaliyet türü ara"
          className="h-14 w-full rounded-2xl border border-slate-200 bg-white pl-12 pr-12 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("")
              searchRef.current?.focus()
            }}
            aria-label="Aramayı temizle"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {!searching && recent.length > 0 && (
        <section className="mt-6">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Clock className="h-3.5 w-3.5" /> Son kullandıklarınız
          </h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {recent.map((o) => {
              const Icon = MAIN_TYPE_ICONS[o.mainType]
              return (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => open(o)}
                  className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-indigo-300 hover:text-indigo-700"
                >
                  <Icon className="h-4 w-4 text-slate-400" />
                  {o.label}
                </button>
              )
            })}
          </div>
        </section>
      )}

      {searching ? (
        <section className="mt-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {filtered.length} sonuç
          </p>
          {filtered.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-slate-200 px-6 py-10 text-center text-sm text-slate-500">
              “{query}” ile eşleşen faaliyet türü yok. Farklı bir kelime deneyin.
            </div>
          ) : (
            <OptionGrid options={filtered} onOpen={open} />
          )}
        </section>
      ) : (
        GROUP_ORDER.map((g) => {
          const list = options.filter((o) => o.group === g)
          if (list.length === 0) return null
          return (
            <section key={g} className="mt-8">
              <h2 className="text-sm font-semibold text-slate-900">{ACTIVITY_TYPE_GROUP_LABELS[g].title}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{ACTIVITY_TYPE_GROUP_LABELS[g].description}</p>
              <OptionGrid options={list} onOpen={open} />
            </section>
          )
        })
      )}
    </div>
  )
}

function OptionGrid({
  options,
  onOpen,
}: {
  options: ActivityTypeOption[]
  onOpen: (o: ActivityTypeOption) => void
}) {
  return (
    <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {options.map((o) => {
        const Icon = MAIN_TYPE_ICONS[o.mainType]
        return (
          <button
            key={o.key}
            type="button"
            onClick={() => onOpen(o)}
            className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:-translate-y-px hover:border-indigo-300 hover:shadow-md focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100"
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 ${MAIN_TYPE_ICON_STYLES[o.mainType]}`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900">{o.label}</span>
              <span className="block truncate text-xs text-slate-500">
                {o.mainLabel} · {o.hint}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-500" />
          </button>
        )
      })}
    </div>
  )
}
