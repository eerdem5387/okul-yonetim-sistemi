"use client"

import type { ReactNode } from "react"
import { Lock } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { BLOCKING_ERRORS, ERROR_LABELS } from "./shared"

/** Adım içeriğindeki bölüm kartı */
export function Section({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn("rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-5", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          {description && <div className="mt-0.5 text-sm text-gray-600">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

/** Kilitli adım açıldığında nedenini gösterir */
export function LockedNotice({ reason, onGo, goLabel }: { reason: string; onGo?: () => void; goLabel?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center">
      <span className="rounded-full bg-gray-100 p-3 text-gray-500">
        <Lock className="h-5 w-5" />
      </span>
      <p className="max-w-md text-sm text-gray-700">{reason}</p>
      {onGo && (
        <Button size="sm" variant="outline" onClick={onGo}>
          {goLabel ?? "Sıradaki adıma git"}
        </Button>
      )}
    </div>
  )
}

export function ErrorChips({ codes }: { codes: string[] }) {
  if (!codes.length) return <span className="text-xs text-green-700">Sorunsuz</span>
  return (
    <span className="flex flex-wrap gap-1">
      {codes.map((c) => (
        <span
          key={c}
          className={cn(
            "rounded px-1.5 py-0.5 text-[11px]",
            BLOCKING_ERRORS.has(c) ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"
          )}
        >
          {ERROR_LABELS[c] ?? c}
        </span>
      ))}
    </span>
  )
}
