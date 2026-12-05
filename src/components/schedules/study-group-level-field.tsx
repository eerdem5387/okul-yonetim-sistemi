"use client"

import { useEffect, useState } from "react"
import { AlertTriangle, Clock, Sparkles } from "lucide-react"
import { CLUB_GRADE_LEVELS } from "@/lib/club-grade-levels"

const ORTAOKUL = [5, 6, 7, 8]
const LISE = [9, 10, 11, 12]
const ALL = [...CLUB_GRADE_LEVELS] as number[]

type Mode = "all" | "ortaokul" | "lise" | "custom"

const sameSet = (a: number[], b: number[]) => a.length === b.length && b.every((n) => a.includes(n))
const sorted = (xs: Iterable<number>) => [...new Set(xs)].sort((a, b) => a - b)

function modeOf(value: number[]): Mode {
  if (value.length === 0 || sameSet(value, ALL)) return "all"
  if (sameSet(value, ORTAOKUL)) return "ortaokul"
  if (sameSet(value, LISE)) return "lise"
  return "custom"
}

function levelsText(levels: number[]) {
  return levels.map((n) => `${n}.`).join(", ") + " sınıf"
}

const MODES: { id: Mode; title: string; sub: string }[] = [
  { id: "all", title: "Tüm sınıflar", sub: "5–12" },
  { id: "ortaokul", title: "Ortaokul", sub: "5–8" },
  { id: "lise", title: "Lise", sub: "9–12" },
  { id: "custom", title: "Belirli sınıflar", sub: "Kendim seçeyim" },
]

/**
 * ÖÇG grubunun hangi sınıf düzeylerindeki öğrencilere yönelik olduğunu seçer.
 * Ders/şube seçimi değildir; program atamada hangi saat çizelgesinin kullanılacağını belirler.
 */
export function StudyGroupLevelField({
  value,
  onChange,
  studentLevels,
  auto,
}: {
  value: number[]
  onChange: (next: number[]) => void
  /** Seçili öğrencilerin sınıf düzeyleri (tekrarsız). */
  studentLevels: number[]
  /** Düzey öğrencilere göre otomatik izleniyor mu (yeni grupta, elle değiştirilene kadar). */
  auto: boolean
}) {
  // "Belirli sınıflar" açıkken 5-8 gibi bir ön ayara denk gelinse de çipler kaybolmasın
  const [customOpen, setCustomOpen] = useState(() => modeOf(value) === "custom")
  useEffect(() => {
    if (modeOf(value) === "custom") setCustomOpen(true)
    else if (auto) setCustomOpen(false)
  }, [value, auto])
  const mode: Mode = customOpen ? "custom" : modeOf(value)
  const levels = mode === "custom" ? sorted(value) : value.length === 0 ? ALL : sorted(value)
  const hasOrta = levels.some((n) => n <= 8)
  const hasLise = levels.some((n) => n >= 9)

  const pick = (m: Mode) => {
    setCustomOpen(m === "custom")
    if (m === "all") onChange(ALL)
    else if (m === "ortaokul") onChange(ORTAOKUL)
    else if (m === "lise") onChange(LISE)
    else if (mode !== "custom") {
      // Belirli sınıflara geçerken öğrencilerin düzeylerinden başla; yoksa boş
      onChange(studentLevels.length > 0 ? sorted(studentLevels) : [])
    }
  }

  const toggle = (n: number) => {
    onChange(sorted(levels.includes(n) ? levels.filter((x) => x !== n) : [...levels, n]))
  }

  const missing = studentLevels.filter((n) => !levels.includes(n))
  const suggestion = sorted(studentLevels)
  const canSuggest = !auto && suggestion.length > 0 && !sameSet(levels, suggestion)

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Sınıf düzeyi" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {MODES.map((m) => {
          const on = mode === m.id
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => pick(m.id)}
              className={`rounded-xl border px-3 py-2 text-left transition ${
                on
                  ? "border-violet-600 bg-violet-600 text-white shadow-sm"
                  : "border-gray-200 bg-white text-gray-700 hover:border-violet-300 hover:bg-violet-50"
              }`}
            >
              <span className="block text-sm font-semibold">{m.title}</span>
              <span className={`block text-[11px] ${on ? "text-violet-100" : "text-gray-500"}`}>{m.sub}</span>
            </button>
          )
        })}
      </div>

      {mode === "custom" && (
        <div>
          <p className="mb-1.5 text-xs text-gray-500">Bir veya birden fazla sınıf düzeyi işaretleyin:</p>
          <div className="flex flex-wrap gap-1.5">
            {ALL.map((n) => {
              const on = levels.includes(n)
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(n)}
                  className={`h-8 min-w-[3.25rem] rounded-lg border px-2 text-xs font-medium ${
                    on
                      ? "border-violet-600 bg-violet-100 text-violet-900"
                      : "border-gray-200 bg-white text-gray-600 hover:border-violet-300"
                  }`}
                >
                  {on ? "✓ " : ""}
                  {n}. sınıf
                </button>
              )
            })}
          </div>
          {levels.length === 0 && (
            <p className="mt-1.5 text-xs font-medium text-rose-600">En az bir sınıf düzeyi seçin.</p>
          )}
        </div>
      )}

      {auto && suggestion.length > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-violet-700">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          Seçtiğiniz öğrencilere göre otomatik ayarlandı. Değiştirirseniz sizin seçiminiz korunur.
        </p>
      )}

      {missing.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">
            Grupta {levelsText(missing)} öğrencisi var ama bu düzey seçili değil.
          </span>
          <button
            type="button"
            onClick={() => onChange(suggestion)}
            className="rounded-md bg-amber-600 px-2 py-1 font-medium text-white hover:bg-amber-700"
          >
            Öğrencilere göre ayarla
          </button>
        </div>
      ) : canSuggest ? (
        <button
          type="button"
          onClick={() => onChange(suggestion)}
          className="text-xs font-medium text-violet-700 underline-offset-2 hover:underline"
        >
          Öğrencilere göre daralt ({levelsText(suggestion)})
        </button>
      ) : null}

      {levels.length > 0 && (
      <div className="flex items-start gap-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />
        <span>
          Program atarken{" "}
          <b className="text-gray-800">
            {hasOrta && hasLise ? "ortaokul ve lise" : hasLise ? "lise" : "ortaokul"}
          </b>{" "}
          ders/etüt saatleri gösterilir.
        </span>
      </div>
      )}
    </div>
  )
}
