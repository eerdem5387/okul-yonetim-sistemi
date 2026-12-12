"use client"

import Link from "next/link"
import { Printer } from "lucide-react"
import { CHANNEL_TR, formatDateTime, formatTL, StatusPill, TOPUP_STATUS_TR, topUpTone } from "./shared"

export type TopUpListRow = {
  id: string
  studentId: string
  studentName: string
  channel: string
  amountKurus: number
  status: string
  receiptNo: number
  documentNo: string | null
  note: string | null
  staffId: string | null
  staffName: string | null
  approvedBy: string | null
  voidedBy: string | null
  voidReason: string | null
  batchId: string | null
  createdAt: string
}

/** Yüklemeler ve onay ekranlarının ortak tablosu; satır sonu düğmeleri çağıran verir */
export function TopUpsTable({ rows, actions }: { rows: TopUpListRow[]; actions?: (row: TopUpListRow) => React.ReactNode }) {
  if (!rows.length) return <p className="rounded-xl border border-slate-200 bg-white px-3 py-6 text-center text-sm text-slate-500">Kayıt yok.</p>
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-slate-600">
          <tr>
            <th className="px-3 py-2 font-medium">Makbuz</th>
            <th className="px-3 py-2 font-medium">Zaman</th>
            <th className="px-3 py-2 font-medium">Öğrenci</th>
            <th className="px-3 py-2 font-medium">Yöntem</th>
            <th className="px-3 py-2 font-medium">Belge no / açıklama</th>
            <th className="px-3 py-2 font-medium">Yapan</th>
            <th className="px-3 py-2 font-medium">Durum</th>
            <th className="px-3 py-2 text-right font-medium">Tutar</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} className="border-t border-slate-100 align-top">
              <td className="px-3 py-2 font-mono">{t.receiptNo}</td>
              <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(t.createdAt)}</td>
              <td className="px-3 py-2">
                <Link href={`/kartli-odeme/ogrenci/${t.studentId}`} className="text-blue-700 hover:underline">
                  {t.studentName}
                </Link>
              </td>
              <td className="px-3 py-2">
                {CHANNEL_TR[t.channel] ?? t.channel}
                {t.batchId ? <div className="text-xs text-slate-500">Excel</div> : null}
              </td>
              <td className="px-3 py-2 text-slate-600">{[t.documentNo, t.note].filter(Boolean).join(" · ") || "—"}</td>
              <td className="px-3 py-2">
                {t.staffName ?? "—"}
                {t.approvedBy ? <div className="text-xs text-slate-500">Onay: {t.approvedBy}</div> : null}
              </td>
              <td className="px-3 py-2">
                <StatusPill tone={topUpTone(t.status)}>{TOPUP_STATUS_TR[t.status] ?? t.status}</StatusPill>
                {t.voidReason ? <div className="mt-1 text-xs text-slate-500">{t.voidedBy ? `${t.voidedBy}: ` : ""}{t.voidReason}</div> : null}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{formatTL(t.amountKurus)}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap">
                {t.status === "COMPLETED" ? (
                  <a href={`/kartli-odeme/makbuz/${t.id}`} target="_blank" rel="noreferrer" className="mr-3 inline-flex items-center gap-1 text-xs text-blue-700 hover:underline">
                    <Printer className="h-3.5 w-3.5" /> Makbuz
                  </a>
                ) : null}
                {actions?.(t)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
