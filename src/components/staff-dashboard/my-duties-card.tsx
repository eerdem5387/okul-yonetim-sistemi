"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { ChevronDown, ChevronUp, ClipboardCheck, Loader2 } from "lucide-react"
import type { StaffDutyReport } from "@/lib/duties/compute"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { DutyResultCards, PendingList } from "./staff-overview"

/** Öğretmen / rehberlik anasayfası: "Sorumluluklarım" özeti ve bekleyen işler */
export function MyDutiesCard() {
  const [report, setReport] = useState<StaffDutyReport | null>(null)
  const [state, setState] = useState<"loading" | "ready" | "error">("loading")
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch("/api/duties/me", { headers: staffAuthHeaders(), cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return
        if (!res.ok) return setState("error")
        const body = (await res.json()) as { report: StaffDutyReport | null }
        setReport(body.report)
        setState("ready")
      })
      .catch(() => !cancelled && setState("error"))
    return () => {
      cancelled = true
    }
  }, [])

  if (state === "error" || (state === "ready" && (!report || !report.results.length))) return null
  const staffId = report?.staff.id
  const openCount = report?.results.reduce((s, r) => s + r.open, 0) ?? 0

  return (
    <section className="mb-6 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-blue-600" aria-hidden />
          <h2 className="text-lg font-semibold text-gray-900">Sorumluluklarım</h2>
          {state === "ready" && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${openCount ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>
              {openCount ? `${openCount} bekleyen` : "Hepsi güncel"}
            </span>
          )}
        </div>
        {staffId && (
          <Link href={`/personel/${staffId}`} className="text-sm font-medium text-blue-700 hover:underline">
            Panomu aç
          </Link>
        )}
      </div>
      {state === "loading" || !report ? (
        <div className="flex h-24 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
        </div>
      ) : (
        <>
          <DutyResultCards results={report.results} />
          {openCount > 0 && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-sm font-medium text-gray-700 hover:text-gray-900"
                aria-expanded={open}
              >
                {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                Bekleyen işleri {open ? "gizle" : "göster"}
              </button>
              {open && (
                <div className="mt-3">
                  <PendingList results={report.results} limitPerRule={5} />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
