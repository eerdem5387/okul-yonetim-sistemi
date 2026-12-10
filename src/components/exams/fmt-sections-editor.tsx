"use client"

import { Input } from "@/components/ui/input"
import type { FmtSection } from "./shared"

/** .fmt önizlemesindeki dersleri ve soru sayılarını düzeltme tablosu */
export function FmtSectionsEditor({
  sections,
  onChange,
  disabled,
}: {
  sections: FmtSection[]
  onChange: (sections: FmtSection[]) => void
  disabled?: boolean
}) {
  let next = 1
  const rows = sections.map((sec) => {
    const from = next
    next += sec.activeLength
    return { sec, from, to: next - 1 }
  })
  const total = sections.reduce((n, s) => n + s.activeLength, 0)

  const update = (i: number, patch: Partial<FmtSection>) => {
    const copy = [...sections]
    copy[i] = { ...copy[i]!, ...patch }
    onChange(copy)
  }

  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[1fr_96px_72px] gap-2 px-1 text-xs font-medium text-gray-500 sm:grid">
        <span>Ders</span>
        <span>Soru sayısı</span>
        <span className="text-right">Sorular</span>
      </div>
      <ul className="space-y-2">
        {rows.map(({ sec, from, to }, i) => (
          <li key={i} className="grid grid-cols-[1fr_80px] items-center gap-2 sm:grid-cols-[1fr_96px_72px]">
            <Input
              aria-label={`${i + 1}. ders adı`}
              value={sec.name}
              disabled={disabled}
              onChange={(e) => update(i, { name: e.target.value })}
            />
            <Input
              aria-label={`${sec.name} soru sayısı`}
              type="number"
              inputMode="numeric"
              min={1}
              value={sec.activeLength}
              disabled={disabled}
              onChange={(e) => update(i, { activeLength: Math.max(1, Number(e.target.value) || 1) })}
            />
            <span className="col-span-2 -mt-1 text-xs text-gray-500 sm:col-span-1 sm:mt-0 sm:text-right sm:text-sm">
              {from}–{to}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500">
        Toplam <strong>{total}</strong> soru. Soru sayısı formdaki sütundan fazla olamaz; LGS formlarında çoğunlukla 20 ya da 10 olur.
      </p>
    </div>
  )
}
