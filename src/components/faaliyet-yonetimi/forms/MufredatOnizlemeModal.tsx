"use client"

import { Fragment, useEffect } from "react"
import { BookOpen, X } from "lucide-react"
import type { MufredatHafta } from "@/lib/activity-types-config"
import { formatMufredatWeekLabel } from "@/lib/mufredat-pdf"

interface Props {
  baslik: string
  akademikYil: string | null
  mufredat: MufredatHafta[]
  onClose: () => void
}

/** Faaliyete eklenecek müfredatın salt okunur önizlemesi (PDF'e bu tablo basılır). */
export function MufredatOnizlemeModal({ baslik, akademikYil, mufredat, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Müfredat önizlemesi"
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <BookOpen className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900">Müfredat</h2>
            <p className="truncate text-xs text-slate-500">
              {baslik}
              {akademikYil ? ` · ${akademikYil.replace("-", "–")}` : ""} · {mufredat.length} satır
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <p className="border-b border-slate-100 bg-slate-50 px-5 py-2 text-xs text-slate-500">
          Bu müfredat faaliyetin PDF belgesine otomatik eklenir; sizin bir şey girmeniz gerekmez.
        </p>
        <div className="overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_rgb(226_232_240)]">
              <tr className="text-slate-500">
                <th className="w-20 px-4 py-2.5 font-semibold">Hafta</th>
                <th className="w-48 px-4 py-2.5 font-semibold">Konu</th>
                <th className="px-4 py-2.5 font-semibold">İçerik</th>
                <th className="hidden px-4 py-2.5 font-semibold md:table-cell">Hedef</th>
              </tr>
            </thead>
            <tbody>
              {mufredat.map((row, i) => (
                <Fragment key={i}>
                  {row.ay && (
                    <tr>
                      <td
                        colSpan={4}
                        className="bg-slate-50 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
                      >
                        {row.ay}
                      </td>
                    </tr>
                  )}
                  <tr className="border-t border-slate-100 align-top">
                    <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-500">
                      {formatMufredatWeekLabel(row.hafta)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{row.konu}</td>
                    <td className="px-4 py-2.5 text-slate-600">{row.icerik}</td>
                    <td className="hidden px-4 py-2.5 text-slate-500 md:table-cell">{row.hedef}</td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
