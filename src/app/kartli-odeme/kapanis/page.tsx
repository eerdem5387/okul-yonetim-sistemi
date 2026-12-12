"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { notify } from "@/lib/notify"
import { parseAmountInput } from "@/lib/wallet/money"
import { api, errorMessage, Field, formatDateTime, formatTL, inputClass, StatusPill, todayKey, WalletShell } from "../shared"

type Row = {
  staffId: string
  staffName: string
  isMe: boolean
  cashCount: number
  liveExpectedKurus: number
  closedAt: string | null
  expectedKurus: number | null
  countedKurus: number | null
  differenceKurus: number | null
  note: string | null
}

export default function KapanisPage() {
  return (
    <WalletShell
      title="Nakit kapanışı"
      description="Gün sonunda kasadaki nakdi sayıp sistemdeki nakit yüklemelerle karşılaştırın. Kapanıştan sonra o gün için nakit yükleme alınmaz."
    >
      {() => <Closing />}
    </WalletShell>
  )
}

function Closing() {
  const [date, setDate] = useState(todayKey())
  const [data, setData] = useState<{ today: string; rows: Row[]; canSeeAll: boolean } | null>(null)
  const [counted, setCounted] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setData(await api(`/api/wallet/cash-session?date=${date}`))
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }, [date])
  useEffect(() => {
    void load()
  }, [load])

  if (!data) return <p className="text-sm text-slate-500">Yükleniyor…</p>
  const me = data.rows.find((r) => r.isMe)
  const isToday = date === data.today
  const countedKurus = parseAmountInput(counted)
  const diff = me && countedKurus !== null ? countedKurus - me.liveExpectedKurus : null

  const close = async () => {
    if (countedKurus === null) return
    setBusy(true)
    try {
      await api("/api/wallet/cash-session", { method: "POST", body: { counted, note } })
      notify("Kapanış kaydedildi.", "success")
      setCounted("")
      setNote("")
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <label className="block w-48 space-y-1">
        <span className="text-sm font-medium text-slate-700">Gün</span>
        <input type="date" className={inputClass} value={date} max={data.today} onChange={(e) => setDate(e.target.value || data.today)} />
      </label>

      {me ? (
        <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="font-semibold text-slate-900">Benim kasam</h3>
          <p className="mt-1 text-sm text-slate-600">
            {me.cashCount} nakit yükleme · sistemdeki tutar <b className="tabular-nums">{formatTL(me.liveExpectedKurus)}</b>
          </p>
          {me.closedAt ? (
            <div className="mt-3 space-y-1 text-sm">
              <StatusPill tone="green">Kapanış yapıldı · {formatDateTime(me.closedAt)}</StatusPill>
              <p>
                Beklenen {formatTL(me.expectedKurus ?? 0)} · Sayılan {formatTL(me.countedKurus ?? 0)} · Fark{" "}
                <b className={me.differenceKurus ? "text-red-700" : ""}>{formatTL(me.differenceKurus ?? 0)}</b>
              </p>
              {me.note ? <p className="text-slate-600">{me.note}</p> : null}
            </div>
          ) : isToday ? (
            <div className="mt-4 space-y-3">
              <Field label="Kasada sayılan nakit (₺)">
                <input className={inputClass} inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} />
              </Field>
              {diff !== null && diff !== 0 ? (
                <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
                  Fark {formatTL(diff)} ({diff > 0 ? "fazla" : "eksik"}). Açıklama yazın.
                </p>
              ) : null}
              <Field label="Açıklama">
                <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              <Button onClick={() => void close()} disabled={busy || countedKurus === null || (diff !== 0 && !note.trim())}>
                Kapanışı yap
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Bu gün için kapanış yapılmamış.</p>
          )}
        </div>
      ) : null}

      {data.canSeeAll ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-3 py-2 font-medium">Personel</th>
                <th className="px-3 py-2 text-right font-medium">Nakit yükleme</th>
                <th className="px-3 py-2 text-right font-medium">Sistemdeki</th>
                <th className="px-3 py-2 text-right font-medium">Sayılan</th>
                <th className="px-3 py-2 text-right font-medium">Fark</th>
                <th className="px-3 py-2 font-medium">Kapanış</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.staffId} className="border-t border-slate-100">
                  <td className="px-3 py-2">{r.staffName}</td>
                  <td className="px-3 py-2 text-right">{r.cashCount}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatTL(r.liveExpectedKurus)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.countedKurus !== null ? formatTL(r.countedKurus) : "—"}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${r.differenceKurus ? "text-red-700" : ""}`}>
                    {r.differenceKurus !== null ? formatTL(r.differenceKurus) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {r.closedAt ? <StatusPill tone="green">{formatDateTime(r.closedAt)}</StatusPill> : <StatusPill tone="amber">Yapılmadı</StatusPill>}
                    {r.note ? <div className="mt-1 text-xs text-slate-500">{r.note}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
