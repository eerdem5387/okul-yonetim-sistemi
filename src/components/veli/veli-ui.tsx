"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { ChevronRight, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { STAFF_DEPARTMENT_LABELS } from "@/lib/hr/constants"
import type { useVeliStudent } from "@/components/veli/use-veli-student"

type VeliState = ReturnType<typeof useVeliStudent>

/** Birden çok çocuğu olan veliler için öğrenci seçici; tek çocukta görünmez. */
export function ChildSwitcher({ veli }: { veli: VeliState }) {
  if (veli.students.length <= 1) return null
  return (
    <div role="tablist" aria-label="Öğrenci seçimi" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {veli.students.map((s) => {
        const on = s.id === veli.activeId
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => veli.setActive(s.id)}
            className={cn(
              "min-h-11 shrink-0 rounded-full border px-4 text-sm transition-colors",
              on
                ? "border-slate-900 bg-slate-900 font-semibold text-white"
                : "border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50"
            )}
          >
            {s.firstName} {s.lastName}
          </button>
        )
      })}
    </div>
  )
}

/** Veli sayfalarının ortak iskeleti: başlık, alt başlık, çocuk seçici ve içerik. */
export function VeliPage({
  title,
  subtitle,
  veli,
  children,
  width = "max-w-4xl",
}: {
  title: string
  subtitle?: string
  veli: VeliState
  children: ReactNode
  width?: string
}) {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className={cn("mx-auto space-y-5 px-4 py-6 sm:px-6", width)}>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {subtitle ? <p className="mt-1 text-sm text-slate-500">{subtitle}</p> : null}
        </header>
        <ChildSwitcher veli={veli} />
        {children}
      </div>
    </div>
  )
}

export function VeliCard({
  title,
  href,
  action = "Tümü",
  badge,
  children,
  id,
}: {
  title?: string
  href?: string
  action?: string
  badge?: ReactNode
  children: ReactNode
  id?: string
}) {
  return (
    <section id={id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      {title ? (
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {badge}
          </div>
          {href ? (
            <Link href={href} className="flex items-center gap-0.5 text-sm font-medium text-emerald-700 hover:underline">
              {action} <ChevronRight className="h-4 w-4" />
            </Link>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

export type Tone = "green" | "amber" | "red" | "indigo" | "slate" | "blue" | "orange"

const TONES: Record<Tone, string> = {
  green: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-rose-50 text-rose-800 ring-rose-200",
  indigo: "bg-indigo-50 text-indigo-800 ring-indigo-200",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200",
  orange: "bg-orange-50 text-orange-800 ring-orange-200",
}

export function Pill({ label, tone = "slate" }: { label: string; tone?: Tone }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone])}>
      {label}
    </span>
  )
}

export function VeliLoading({ label = "Yükleniyor…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
      <Loader2 className="h-5 w-5 animate-spin" /> {label}
    </div>
  )
}

export function VeliEmpty({ title, message }: { title: string; message?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <p className="font-medium text-slate-800">{title}</p>
      {message ? <p className="mt-1 text-sm text-slate-500">{message}</p> : null}
    </div>
  )
}

export function VeliError({ message }: { message: string }) {
  return <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{message}</p>
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return ""
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })
}

export function localDateString(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export const COMMENT_TYPE_LABELS: Record<string, string> = {
  ACADEMIC: "Akademik",
  BEHAVIORAL: "Davranışsal",
  GENERAL: "Genel",
}

/** Personel bölümü etiketi (görüşü yazan kişi için) */
export function departmentLabel(value: string): string {
  return (STAFF_DEPARTMENT_LABELS as Record<string, string>)[value] ?? value
}

export const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  ETKINLIK: "Etkinlik",
  GEZI: "Gezi",
  PROJE: "Proje",
  SINAV: "Sınav",
  YARISMA: "Yarışma",
  SEMINER: "Seminer",
  WORKSHOP: "Workshop",
  SPORT: "Spor",
  SANAT: "Sanat",
  SOSYAL: "Sosyal Sorumluluk",
  DIL: "Dil Faaliyeti",
  BILIM: "Bilim",
  DEGER: "Değerler Eğitimi",
  DIGER: "Diğer",
}
