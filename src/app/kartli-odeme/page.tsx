"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { Search } from "lucide-react"
import { api, errorMessage, formatTL, inputClass, StatusPill, WalletShell } from "./shared"

type Row = {
  id: string
  firstName: string
  lastName: string
  tcNumber: string
  className: string
  balanceKurus: number | null
  walletStatus: string | null
  paymentCode: string | null
  activeCards: number
  left: boolean
}

const FILTERS = [
  { id: "all", label: "Tümü" },
  { id: "nocard", label: "Kartı olmayan" },
  { id: "negative", label: "Bakiyesi eksi" },
  { id: "frozen", label: "Dondurulmuş" },
  { id: "left", label: "Ayrılan (iade bekleyen)" },
] as const

const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim()

export default function KartliOdemePage() {
  return (
    <WalletShell title="Kartlı Ödeme" description="Öğrenci bakiyeleri, kartlar ve harcama limitleri.">
      {() => <StudentList />}
    </WalletShell>
  )
}

function StudentList() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all")

  useEffect(() => {
    api<{ students: Row[] }>("/api/wallet/students")
      .then((d) => setRows(d.students))
      .catch((e) => setError(errorMessage(e)))
  }, [])

  const visible = useMemo(() => {
    if (!rows) return []
    const q = norm(query)
    return rows.filter((r) => {
      if (filter === "nocard" && (r.activeCards > 0 || r.left)) return false
      if (filter === "negative" && !(r.balanceKurus !== null && r.balanceKurus < 0)) return false
      if (filter === "frozen" && r.walletStatus !== "FROZEN") return false
      if (filter === "left" && !r.left) return false
      if (filter !== "left" && filter !== "all" && r.left) return false
      if (!q) return true
      return (
        norm(`${r.firstName} ${r.lastName}`).includes(q) ||
        r.tcNumber.includes(q) ||
        norm(r.className).includes(q) ||
        (r.paymentCode ? norm(r.paymentCode).includes(q) : false)
      )
    })
  }, [rows, query, filter])

  const totals = useMemo(() => {
    const list = rows ?? []
    return {
      balance: list.reduce((sum, r) => sum + (r.balanceKurus ?? 0), 0),
      withCard: list.filter((r) => r.activeCards > 0).length,
      count: list.filter((r) => !r.left).length,
    }
  }, [rows])

  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!rows) return <p className="text-sm text-slate-500">Öğrenciler yükleniyor…</p>

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Toplam öğrenci bakiyesi" value={formatTL(totals.balance)} />
        <Stat label="Kartı tanımlı öğrenci" value={`${totals.withCard} / ${totals.count}`} />
        <Stat label="Listede" value={`${visible.length} öğrenci`} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className={`${inputClass} pl-9`}
            placeholder="Ad, TC, sınıf veya ödeme kodu"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-lg px-3 py-1.5 text-sm ${filter === f.id ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-3 py-2 font-medium">Öğrenci</th>
              <th className="px-3 py-2 font-medium">Sınıf</th>
              <th className="px-3 py-2 font-medium">Ödeme kodu</th>
              <th className="px-3 py-2 font-medium">Kart</th>
              <th className="px-3 py-2 text-right font-medium">Bakiye</th>
            </tr>
          </thead>
          <tbody>
            {visible.slice(0, 300).map((r) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-2">
                  <Link href={`/kartli-odeme/ogrenci/${r.id}`} className="font-medium text-blue-700 hover:underline">
                    {r.firstName} {r.lastName}
                  </Link>
                  {r.left ? <span className="ml-2"><StatusPill tone="slate">Ayrıldı</StatusPill></span> : null}
                  {r.walletStatus === "FROZEN" && !r.left ? <span className="ml-2"><StatusPill tone="amber">Dondurulmuş</StatusPill></span> : null}
                </td>
                <td className="px-3 py-2 text-slate-600">{r.className}</td>
                <td className="px-3 py-2 font-mono text-slate-600">{r.paymentCode ?? "—"}</td>
                <td className="px-3 py-2">
                  {r.activeCards > 0 ? <StatusPill tone="green">Tanımlı</StatusPill> : <StatusPill tone="slate">Yok</StatusPill>}
                </td>
                <td className={`px-3 py-2 text-right tabular-nums ${r.balanceKurus !== null && r.balanceKurus < 0 ? "text-red-600" : ""}`}>
                  {r.balanceKurus === null ? "—" : formatTL(r.balanceKurus)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length > 300 ? (
          <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
            İlk 300 öğrenci gösteriliyor; aramayı daraltın.
          </p>
        ) : null}
        {visible.length === 0 ? <p className="px-3 py-6 text-center text-sm text-slate-500">Eşleşen öğrenci yok.</p> : null}
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{value}</div>
    </div>
  )
}
