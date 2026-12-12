"use client"

import { useParams } from "next/navigation"
import { useEffect, useState } from "react"
import { Printer } from "lucide-react"
import { api, CHANNEL_TR, errorMessage, formatDate, formatDateTime, formatTL, TOPUP_STATUS_TR } from "../../shared"

type Receipt = {
  topUp: {
    receiptNo: number
    channel: string
    amountKurus: number
    status: string
    documentNo: string | null
    transactionDate: string | null
    note: string | null
    staffName: string | null
    approvedBy: string | null
    createdAt: string
  }
  student: { name: string; tcMasked: string; grade: string; paymentCode: string }
}

/** Yazdırılabilir yükleme makbuzu (tarayıcıdan PDF olarak da kaydedilebilir) */
export default function MakbuzPage() {
  const { id } = useParams<{ id: string }>()
  const [data, setData] = useState<Receipt | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<Receipt>(`/api/wallet/topups/${id}`)
      .then(setData)
      .catch((e) => setError(errorMessage(e)))
  }, [id])

  if (error) return <p className="p-6 text-sm text-red-600">{error}</p>
  if (!data) return <p className="p-6 text-sm text-slate-500">Yükleniyor…</p>
  const t = data.topUp
  const rows: [string, string][] = [
    ["Öğrenci", data.student.name],
    ["Sınıf", data.student.grade],
    ["TC", data.student.tcMasked],
    ["Ödeme kodu", data.student.paymentCode],
    ["Ödeme yöntemi", CHANNEL_TR[t.channel] ?? t.channel],
    ...(t.documentNo ? ([["Dekont / slip no", t.documentNo]] as [string, string][]) : []),
    ...(t.transactionDate ? ([["İşlem tarihi", formatDate(t.transactionDate)]] as [string, string][]) : []),
    ...(t.note ? ([["Açıklama", t.note]] as [string, string][]) : []),
    ["Teslim alan", t.staffName ?? ""],
    ...(t.approvedBy ? ([["Onaylayan", t.approvedBy]] as [string, string][]) : []),
  ]

  return (
    <div className="mx-auto max-w-md p-6 print:p-0">
      <style>{`@media print { @page { size: A5; margin: 12mm } nav, aside, header { display: none !important } }`}</style>
      <div className="mb-4 flex justify-end print:hidden">
        <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">
          <Printer className="h-4 w-4" /> Yazdır
        </button>
      </div>
      <div className="rounded-xl border border-slate-300 bg-white p-6 print:border-0">
        <div className="text-center">
          <div className="text-lg font-bold">Kartlı Ödeme Yükleme Makbuzu</div>
          <div className="mt-1 text-sm text-slate-600">
            Makbuz no <span className="font-mono font-semibold">{t.receiptNo}</span> · {formatDateTime(t.createdAt)}
          </div>
        </div>
        <div className="my-5 text-center text-3xl font-bold tabular-nums">{formatTL(t.amountKurus)}</div>
        {t.status !== "COMPLETED" ? (
          <p className="mb-4 rounded bg-red-50 p-2 text-center text-sm font-medium text-red-700">{TOPUP_STATUS_TR[t.status]}</p>
        ) : null}
        <dl className="divide-y divide-slate-100 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-1.5">
              <dt className="text-slate-500">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-10 grid grid-cols-2 gap-6 text-center text-xs text-slate-500">
          <div className="border-t border-slate-300 pt-1">Teslim eden</div>
          <div className="border-t border-slate-300 pt-1">Teslim alan</div>
        </div>
      </div>
    </div>
  )
}
