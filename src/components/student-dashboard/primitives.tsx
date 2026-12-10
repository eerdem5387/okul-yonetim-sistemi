"use client"

import { useState, type ReactNode } from "react"
import { BarChart3, Table2, TrendingDown, TrendingUp, Minus } from "lucide-react"
import { cn } from "@/lib/utils"

/** Grafik kartı: başlık (ne gösterdiği), alt başlık, isteğe bağlı grafik/tablo geçişi. */
export function ChartCard({
  title,
  subtitle,
  actions,
  table,
  children,
  className,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  /** Verilirse sağ üstte "Tablo" geçişi çıkar (erişilebilirlik ve kesin değerler için). */
  table?: ReactNode
  children: ReactNode
  className?: string
}) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section className={cn("rounded-2xl border border-slate-200 bg-white p-5 shadow-sm", className)}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {table && (
            <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs" role="group" aria-label="Görünüm">
              <button
                type="button"
                onClick={() => setAsTable(false)}
                aria-pressed={!asTable}
                className={cn(
                  "flex items-center gap-1 rounded-md px-2 py-1",
                  !asTable ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                )}
              >
                <BarChart3 className="h-3.5 w-3.5" /> Grafik
              </button>
              <button
                type="button"
                onClick={() => setAsTable(true)}
                aria-pressed={asTable}
                className={cn(
                  "flex items-center gap-1 rounded-md px-2 py-1",
                  asTable ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                )}
              >
                <Table2 className="h-3.5 w-3.5" /> Tablo
              </button>
            </div>
          )}
        </div>
      </header>
      {asTable && table ? <div className="overflow-x-auto">{table}</div> : children}
    </section>
  )
}

/** KPI kutusu: değer + (varsa) önceki değere göre değişim. */
export function StatTile({
  label,
  value,
  unit,
  delta,
  deltaLabel,
  higherIsBetter = true,
  hint,
  icon,
}: {
  label: string
  value: ReactNode
  unit?: string
  delta?: number | null
  deltaLabel?: string
  higherIsBetter?: boolean
  hint?: ReactNode
  icon?: ReactNode
}) {
  const good = delta != null && delta !== 0 && (delta > 0) === higherIsBetter
  const DeltaIcon = delta == null || delta === 0 ? Minus : delta > 0 ? TrendingUp : TrendingDown
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{label}</span>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="text-[28px] font-semibold leading-none tracking-tight text-slate-900 tabular-nums">{value}</span>
        {unit && <span className="text-sm text-slate-500">{unit}</span>}
      </div>
      {delta != null ? (
        <p
          className={cn(
            "mt-2 flex items-center gap-1 text-xs font-medium",
            delta === 0 ? "text-slate-500" : good ? "text-emerald-700" : "text-red-700"
          )}
        >
          <DeltaIcon className="h-3.5 w-3.5" aria-hidden />
          {deltaLabel}
        </p>
      ) : hint ? (
        <p className="mt-2 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  )
}

/** Grafik üstü lejant: işaret + ad. */
export function Legend({ items }: { items: Array<{ label: string; color: string; dashed?: boolean; square?: boolean }> }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.square ? (
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.color }} aria-hidden />
          ) : (
            <svg width="18" height="8" aria-hidden>
              <line
                x1="1"
                y1="4"
                x2="17"
                y2="4"
                stroke={i.color}
                strokeWidth="2"
                strokeDasharray={i.dashed ? "4 3" : undefined}
                strokeLinecap="round"
              />
            </svg>
          )}
          {i.label}
        </li>
      ))}
    </ul>
  )
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center">
      {icon && <div className="mb-3 text-slate-400">{icon}</div>}
      <p className="font-medium text-slate-800">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
            value === o.value ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Grafik ipucu kutusu (recharts Tooltip içeriği ve HTML hover için ortak görünüm). */
export function TooltipBox({ title, rows }: { title: ReactNode; rows: Array<{ label: string; value: ReactNode; color?: string; dashed?: boolean }> }) {
  return (
    <div className="min-w-[180px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-semibold text-slate-900">{title}</div>
      <dl className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4">
            <dt className="flex items-center gap-1.5 text-slate-600">
              {r.color && (
                <span
                  className="inline-block h-0.5 w-3"
                  style={{ background: r.dashed ? `repeating-linear-gradient(90deg, ${r.color} 0 3px, transparent 3px 5px)` : r.color }}
                  aria-hidden
                />
              )}
              {r.label}
            </dt>
            <dd className="font-medium tabular-nums text-slate-900">{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
