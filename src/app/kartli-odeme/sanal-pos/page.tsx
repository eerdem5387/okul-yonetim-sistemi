"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { RefreshCw, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { notify } from "@/lib/notify"
import { bankRowsFromSheet, reconcile, type BankRow } from "@/lib/wallet/vpos/reconcile"
import {
  api,
  errorMessage,
  formatDateTime,
  formatTL,
  inputClass,
  StatusPill,
  todayKey,
  TOPUP_STATUS_TR,
  topUpTone,
  WalletShell,
} from "../shared"

type Row = {
  id: string
  orderId: string
  amountKurus: number
  status: string
  studentName: string
  createdAt: string
  approvedAt: string | null
  authCode: string | null
  receiptNo: number
  voidReason: string | null
}

type DayData = { day: string; configured: boolean; env: "test" | "production" | null; canRefund: boolean; rows: Row[] }

export default function SanalPosPage() {
  return (
    <WalletShell
      title="Kartla yüklemeler (sanal POS)"
      description="Velilerin uygulamadan kartla yaptığı yüklemeler. Bankanın gün sonu raporunu yükleyip karşılaştırabilir, yüklemeyi karta iade edebilirsiniz."
    >
      {() => <Reconciliation />}
    </WalletShell>
  )
}

function Reconciliation() {
  const [day, setDay] = useState(todayKey())
  const [data, setData] = useState<DayData | null>(null)
  const [bank, setBank] = useState<{ rows: BankRow[]; skipped: number; fileName: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      setData(await api<DayData>(`/api/wallet/vpos?day=${day}`))
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }, [day])

  useEffect(() => {
    void load()
  }, [load])

  const result = useMemo(() => (data && bank ? reconcile(data.rows, bank.rows) : null), [data, bank])

  const totals = useMemo(() => {
    const t = { completed: 0, completedKurus: 0, pending: 0, failed: 0, voided: 0, voidedKurus: 0 }
    for (const r of data?.rows ?? []) {
      if (r.status === "COMPLETED") {
        t.completed++
        t.completedKurus += r.amountKurus
      } else if (r.status === "PENDING") t.pending++
      else if (r.status === "FAILED") t.failed++
      else if (r.status === "VOIDED") {
        t.voided++
        t.voidedKurus += r.amountKurus
      }
    }
    return t
  }, [data])

  const queryPending = async () => {
    setBusy(true)
    try {
      const r = await api<{ checked: number; completed: number; failed: number }>("/api/wallet/vpos", { method: "POST" })
      notify(`${r.checked} bekleyen ödeme soruldu: ${r.completed} tamamlandı, ${r.failed} başarısız.`, "success")
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  const refund = async (row: Row) => {
    const reason = window.prompt(
      `${row.studentName} — ${formatTL(row.amountKurus)} karta iade edilecek ve bakiyeden düşülecek.\nGerekçe:`
    )
    if (!reason?.trim()) return
    setBusy(true)
    try {
      await api(`/api/wallet/topups/${row.id}/vpos-refund`, { method: "POST", body: { reason } })
      notify("İade edildi.", "success")
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    try {
      const XLSX = await import("xlsx")
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" })
      const sheet = wb.Sheets[wb.SheetNames[0]]
      const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null })
      const parsed = bankRowsFromSheet(grid)
      if (!parsed) {
        notify("Raporda sipariş numarası ve tutar sütunları bulunamadı.", "error")
        return
      }
      setBank({ ...parsed, fileName: file.name })
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      if (fileInput.current) fileInput.current.value = ""
    }
  }

  return (
    <div className="space-y-5">
      {data && !data.configured ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Banka bilgileri henüz tanımlı değil; velilerin uygulamasında kartla yükleme görünmez.
        </div>
      ) : data?.env === "test" ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          Sanal POS test ortamında: kartlardan gerçek para çekilmez.
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Gün</span>
          <input type="date" className={inputClass} value={day} max={todayKey()} onChange={(e) => setDay(e.target.value)} />
        </label>
        <Button variant="outline" disabled={busy} onClick={() => void queryPending()}>
          <RefreshCw className="mr-2 h-4 w-4" /> Bekleyenleri bankaya sor
        </Button>
        <Button variant="outline" onClick={() => fileInput.current?.click()}>
          <Upload className="mr-2 h-4 w-4" /> Banka gün sonu raporu
        </Button>
        <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Tamamlanan" value={`${totals.completed} · ${formatTL(totals.completedKurus)}`} />
        <Stat label="Bekleyen" value={String(totals.pending)} />
        <Stat label="Başarısız / vazgeçilen" value={String(totals.failed)} />
        <Stat label="İade edilen" value={`${totals.voided} · ${formatTL(totals.voidedKurus)}`} />
      </div>

      {result && bank ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-slate-900">Banka raporu karşılaştırması — {bank.fileName}</h3>
            <button className="text-sm text-slate-500 underline" onClick={() => setBank(null)}>
              Kaldır
            </button>
          </div>
          <p className="text-sm text-slate-600">
            {bank.rows.length} banka satırı okundu{bank.skipped ? `, ${bank.skipped} satır okunamadı` : ""}. Uyuşan: {result.matched.length}.
          </p>
          <Diff
            title="Bankada tahsil edilmiş, sistemde tamamlanmamış"
            hint="Veliden para çekilmiş ama bakiye yüklenmemiş olabilir: önce 'Bekleyenleri bankaya sor', çözülmezse elle yükleme ya da bankadan iade."
            rows={result.notCompletedInSystem.map((r) => [r.orderId, formatTL(r.bankKurus), r.systemStatus ? TOPUP_STATUS_TR[r.systemStatus] ?? r.systemStatus : "Sistemde yok"])}
          />
          <Diff
            title="Sistemde tamamlanmış, banka raporunda yok"
            hint="Rapor başka bir günü kapsıyor olabilir; değilse bankayla görüşün."
            rows={result.missingInBank.map((r) => [r.orderId, formatTL(r.systemKurus), ""])}
          />
          <Diff
            title="Tutarı farklı"
            hint="Kısmi iade yapılmış olabilir."
            rows={result.amountMismatch.map((r) => [r.orderId, `Sistem ${formatTL(r.systemKurus)}`, `Banka ${formatTL(r.bankKurus)}`])}
          />
          {!result.notCompletedInSystem.length && !result.missingInBank.length && !result.amountMismatch.length ? (
            <p className="text-sm font-medium text-emerald-700">Fark yok: banka raporu ile sistem uyuşuyor.</p>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Saat</th>
              <th className="px-3 py-2">Öğrenci</th>
              <th className="px-3 py-2">Sipariş no</th>
              <th className="px-3 py-2 text-right">Tutar</th>
              <th className="px-3 py-2">Durum</th>
              <th className="px-3 py-2">Provizyon</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {(data?.rows ?? []).map((r) => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                <td className="px-3 py-2">{r.studentName}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.orderId}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatTL(r.amountKurus)}</td>
                <td className="px-3 py-2">
                  <StatusPill tone={topUpTone(r.status)}>{TOPUP_STATUS_TR[r.status] ?? r.status}</StatusPill>
                  {r.voidReason ? <div className="mt-1 text-xs text-slate-500">{r.voidReason}</div> : null}
                </td>
                <td className="px-3 py-2 font-mono text-xs">{r.authCode ?? ""}</td>
                <td className="px-3 py-2 text-right">
                  {r.status === "COMPLETED" && data?.canRefund ? (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void refund(r)}>
                      Karta iade et
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
            {data && !data.rows.length ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                  Bu gün kartla yükleme yok.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {data && data.configured && !data.canRefund ? (
        <p className="text-xs text-slate-500">Banka API bilgileri tanımlı olmadığı için iade bankanın panelinden yapılmalı ve öğrenci sayfasından düzeltme girilmelidir.</p>
      ) : null}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-lg font-semibold text-slate-900">{value}</div>
    </div>
  )
}

function Diff({ title, hint, rows }: { title: string; hint: string; rows: string[][] }) {
  if (!rows.length) return null
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-3">
      <div className="font-medium text-red-800">
        {title} ({rows.length})
      </div>
      <div className="text-xs text-red-700">{hint}</div>
      <ul className="mt-2 space-y-1 text-sm">
        {rows.map((r) => (
          <li key={r[0]} className="flex flex-wrap gap-3 font-mono text-xs text-slate-800">
            {r.map((c, i) => (
              <span key={i}>{c}</span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  )
}
