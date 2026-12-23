"use client"

import { useEffect, useState } from "react"
import { PhoneLink, dayTitle } from "@/app/renewal/randevular/shared"
import { isoDateTR } from "@/lib/dates"
import { RANDEVU_CATEGORY_LABELS, geriSayim, type RandevuDto } from "@/lib/randevularim/rules"
import { timeTR } from "@/lib/renewal-appointments/rules"
import { cn } from "@/lib/utils"

/** Sıradaki randevu ve canlı geri sayımı; süre dolunca `onDue` listeyi tazeler */
export function NextAppointment({ a, showHost, onDue }: { a: RandevuDto; showHost: boolean; onDue: () => void }) {
  const at = new Date(a.appointmentAt).getTime()
  const [left, setLeft] = useState(() => at - Date.now())
  useEffect(() => {
    const tick = () => {
      const ms = at - Date.now()
      setLeft(ms)
      if (ms <= 0) onDue()
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [at, onDue])
  const soon = left <= 30 * 60_000

  return (
    <section aria-label="Sıradaki randevu" className={cn("flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 sm:p-5", soon ? "border-amber-300 bg-amber-50" : "border-blue-200 bg-blue-50")}>
      <div className="min-w-0 text-sm">
        <p className={cn("font-medium", soon ? "text-amber-900" : "text-blue-800")}>Sıradaki randevu</p>
        <p className="mt-1 text-lg font-semibold text-gray-900">
          {a.studentName}
          {a.grade && <span className="ml-2 text-sm font-normal text-gray-600">{a.grade}</span>}
        </p>
        <p className="text-gray-700">
          {isoDateTR(at) === isoDateTR() ? "Bugün" : dayTitle(isoDateTR(at))} {timeTR(a.appointmentAt)} · {RANDEVU_CATEGORY_LABELS[a.category]}
          {showHost && ` · Görüşecek: ${a.hostName || "seçilmedi"}`}
        </p>
        <p className="text-gray-700">
          {a.parentName} · <PhoneLink phone={a.parentPhone} />
        </p>
      </div>
      <div role="timer" className="sm:text-right">
        <p className={cn("text-3xl font-bold tabular-nums", soon ? "text-amber-900" : "text-blue-900")}>{geriSayim(left)}</p>
        <p className="text-sm text-gray-600">kaldı</p>
      </div>
    </section>
  )
}
