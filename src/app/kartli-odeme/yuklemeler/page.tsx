"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { notify } from "@/lib/notify"
import { TopUpsTable, type TopUpListRow } from "../topups-table"
import { api, CHANNEL_TR, errorMessage, formatTL, inputClass, todayKey, WalletShell, type WalletOverview } from "../shared"

export default function YuklemelerPage() {
  return (
    <WalletShell title="Yüklemeler" description="Öğrenci işlerinin gün içinde yaptığı elle yüklemeler.">
      {({ overview, can }) => <TopUpsDay overview={overview} canApprove={can("wallet.approve")} canVoid={can("wallet.create")} />}
    </WalletShell>
  )
}

function TopUpsDay({ overview, canApprove, canVoid }: { overview: WalletOverview; canApprove: boolean; canVoid: boolean }) {
  const [date, setDate] = useState(todayKey())
  const [mine, setMine] = useState(false)
  const [rows, setRows] = useState<TopUpListRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const d = await api<{ topUps: TopUpListRow[] }>(`/api/wallet/topups?date=${date}${mine ? "&mine=1" : ""}`)
      setRows(d.topUps)
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [date, mine])

  useEffect(() => {
    void load()
  }, [load])

  const totals = useMemo(() => {
    const byChannel = new Map<string, { count: number; kurus: number }>()
    for (const r of rows ?? []) {
      if (r.status !== "COMPLETED") continue
      const cur = byChannel.get(r.channel) ?? { count: 0, kurus: 0 }
      byChannel.set(r.channel, { count: cur.count + 1, kurus: cur.kurus + r.amountKurus })
    }
    return [...byChannel.entries()]
  }, [rows])

  const today = todayKey()
  const voidTopUp = async (row: TopUpListRow) => {
    const reason = window.prompt(`Makbuz ${row.receiptNo} (${formatTL(row.amountKurus)}) iptal gerekçesi:`)
    if (!reason?.trim()) return
    try {
      await api(`/api/wallet/topups/${row.id}/void`, { method: "POST", body: { reason } })
      notify("Yükleme iptal edildi.", "success")
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }
  const canVoidRow = (row: TopUpListRow) =>
    canVoid &&
    (row.status === "COMPLETED" || row.status === "AWAITING_APPROVAL") &&
    (canApprove || (row.staffId === overview.staffId && date === today))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block text-sm font-medium text-slate-700">Gün</span>
          <input type="date" className={inputClass} value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Yalnızca benim yaptıklarım
        </label>
      </div>
      {totals.length ? (
        <div className="flex flex-wrap gap-3">
          {totals.map(([channel, t]) => (
            <div key={channel} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-xs text-slate-500">
                {CHANNEL_TR[channel] ?? channel} · {t.count} işlem
              </div>
              <div className="text-lg font-semibold tabular-nums">{formatTL(t.kurus)}</div>
            </div>
          ))}
        </div>
      ) : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {rows ? (
        <TopUpsTable
          rows={rows}
          actions={(row) =>
            canVoidRow(row) ? (
              <button className="text-xs font-medium text-red-700 hover:underline" onClick={() => void voidTopUp(row)}>
                İptal
              </button>
            ) : null
          }
        />
      ) : (
        <p className="text-sm text-slate-500">Yükleniyor…</p>
      )}
    </div>
  )
}
