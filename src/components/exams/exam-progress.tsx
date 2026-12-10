"use client"

import { Check, Lock } from "lucide-react"
import { cn } from "@/lib/utils"
import type { StepId, StepInfo, StepState } from "./lifecycle"

const DOT: Record<StepState, string> = {
  done: "bg-purple-600 border-purple-600 text-white",
  current: "bg-white border-purple-600 text-purple-700 ring-4 ring-purple-100",
  todo: "bg-white border-purple-300 text-purple-500",
  optional: "bg-white border-dashed border-gray-300 text-gray-400",
  locked: "bg-gray-100 border-gray-200 text-gray-400",
}

/** Liste kartı için kompakt 6 adımlı ilerleme göstergesi */
export function ExamProgressCompact({ steps }: { steps: StepInfo[] }) {
  const doneCount = steps.filter((s) => s.state === "done").length
  return (
    <div className="w-full" aria-label={`İlerleme: ${doneCount}/${steps.length} adım tamam`}>
      <ol className="flex items-center">
        {steps.map((s, i) => (
          <li key={s.id} className={cn("flex items-center", i < steps.length - 1 && "flex-1")}>
            <span
              title={`${s.label}${s.note ? `: ${s.note}` : ""}`}
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold",
                DOT[s.state]
              )}
            >
              {s.state === "done" ? <Check className="h-3 w-3" /> : i + 1}
            </span>
            {i < steps.length - 1 && (
              <span className={cn("mx-1 h-0.5 flex-1 rounded", s.state === "done" ? "bg-purple-500" : "bg-gray-200")} />
            )}
          </li>
        ))}
      </ol>
      <ol className="mt-1 hidden grid-cols-6 text-[11px] text-gray-500 sm:grid">
        {steps.map((s, i) => (
          <li
            key={s.id}
            className={cn(
              "truncate",
              i === 0 ? "text-left" : i === steps.length - 1 ? "text-right" : "text-center",
              s.state === "current" && "font-semibold text-purple-700"
            )}
          >
            {s.shortLabel}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Detay sayfasındaki tıklanabilir yaşam döngüsü adım çubuğu */
export function ExamStepBar({
  steps,
  active,
  onSelect,
}: {
  steps: StepInfo[]
  active: StepId
  onSelect: (id: StepId) => void
}) {
  return (
    <nav aria-label="Sınav adımları" className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <ol className="flex min-w-max gap-2 2xl:grid 2xl:min-w-0 2xl:grid-cols-6">
        {steps.map((s, i) => {
          const isActive = s.id === active
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onSelect(s.id)}
                aria-current={isActive ? "step" : undefined}
                className={cn(
                  "flex w-44 items-start gap-2 rounded-xl border bg-white p-2.5 text-left transition 2xl:w-full",
                  isActive ? "border-purple-500 shadow-sm ring-2 ring-purple-100" : "border-gray-200 hover:border-purple-300",
                  s.state === "locked" && !isActive && "bg-gray-50"
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold",
                    DOT[s.state]
                  )}
                >
                  {s.state === "done" ? <Check className="h-3.5 w-3.5" /> : s.state === "locked" ? <Lock className="h-3 w-3" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={cn("block text-sm font-semibold", s.state === "locked" ? "text-gray-500" : "text-gray-900")}>
                    {s.label}
                  </span>
                  <span
                    className={cn(
                      "block truncate text-[11px]",
                      s.state === "current" ? "text-purple-700" : s.state === "locked" ? "text-gray-400" : "text-gray-500"
                    )}
                    title={s.note}
                  >
                    {s.note ?? (s.state === "done" ? "Tamam" : "")}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
