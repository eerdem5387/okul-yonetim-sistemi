"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { AUDIT_ACTION_LABELS, AUDIT_MODEL_LABELS } from "@/lib/audit/labels"

export type AuditLogRow = {
  id: string
  actorId: string | null
  actorType: string
  actorName: string | null
  model: string
  recordId: string | null
  action: string
  changes: unknown
  ip: string | null
  path: string | null
  createdAt: string
}

export type AuditFilters = {
  model?: string
  recordId?: string
  actorId?: string
  action?: string
  from?: string
  to?: string
  q?: string
}

const FIELD_LABELS: Record<string, string> = {
  firstName: "Ad",
  lastName: "Soyad",
  tcNumber: "TC",
  phone: "Telefon",
  email: "E-posta",
  status: "Durum",
  grade: "Sınıf",
  department: "Bölüm",
  isActive: "Aktif",
  granted: "İzin",
  module: "Modül",
  action: "İşlem",
  amount: "Tutar",
  title: "Başlık",
  content: "İçerik",
  notes: "Notlar",
  date: "Tarih",
  dueDate: "Teslim tarihi",
  leftAt: "Ayrılış",
  classId: "Sınıf",
  studentId: "Öğrenci",
  teacherId: "Öğretmen",
  staffId: "Personel",
}

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—"
  if (typeof v === "boolean") return v ? "Evet" : "Hayır"
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const d = new Date(v)
    return d.toLocaleString("tr-TR", { dateStyle: "short", timeStyle: v.endsWith("T00:00:00.000Z") ? undefined : "short" })
  }
  if (typeof v === "object") return JSON.stringify(v)
  return String(v)
}

function Changes({ row }: { row: AuditLogRow }) {
  const c = row.changes as Record<string, unknown> | null
  if (!c || typeof c !== "object") return null
  if (row.action.endsWith("Many")) {
    const count = (c as { count?: number }).count
    return <div className="text-xs text-slate-500">{count != null ? `${count} kayıt` : "Toplu işlem"}</div>
  }
  const entries = Object.entries(c)
  if (!entries.length) return null
  const isDiff = row.action === "update" || row.action === "upsert"
  return (
    <dl className="mt-1 grid gap-x-3 gap-y-0.5 text-xs sm:grid-cols-[minmax(90px,auto)_1fr]">
      {entries.slice(0, 20).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-500">{FIELD_LABELS[k] ?? k}</dt>
          <dd className="break-all text-slate-800">
            {isDiff && Array.isArray(v) && v.length === 2 ? (
              <>
                <span className="text-red-700 line-through decoration-red-300">{fmt(v[0])}</span>
                <span className="mx-1 text-slate-400">→</span>
                <span className="text-emerald-800">{fmt(v[1])}</span>
              </>
            ) : (
              fmt(v)
            )}
          </dd>
        </div>
      ))}
      {entries.length > 20 ? <div className="text-slate-400">… {entries.length - 20} alan daha</div> : null}
    </dl>
  )
}

/** İşlem geçmişi listesi; ekranda süzgeçlerle ya da bir kaydın/personelin geçmişi olarak kullanılır. */
export function AuditLogList({ filters, emptyText = "Kayıt yok." }: { filters: AuditFilters; emptyText?: string }) {
  const [rows, setRows] = useState<AuditLogRow[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const key = JSON.stringify(filters)

  const load = useCallback(
    async (after: string | null) => {
      setLoading(true)
      setError("")
      try {
        const sp = new URLSearchParams()
        for (const [k, v] of Object.entries(JSON.parse(key) as AuditFilters)) if (v) sp.set(k, v)
        if (after) sp.set("cursor", after)
        const res = await fetch(`/api/audit-logs?${sp}`, { headers: staffAuthHeaders(), cache: "no-store" })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || "İşlem geçmişi alınamadı")
        setRows((prev) => (after ? [...prev, ...data.items] : data.items))
        setCursor(data.nextCursor)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setLoading(false)
      }
    },
    [key]
  )

  useEffect(() => {
    void load(null)
  }, [load])

  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!loading && rows.length === 0) return <p className="text-sm text-slate-500">{emptyText}</p>

  return (
    <div className="space-y-2">
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {rows.map((r) => {
          const hasChanges = r.changes && typeof r.changes === "object" && Object.keys(r.changes).length > 0
          return (
            <li key={r.id} className="px-3 py-2">
              <button
                type="button"
                className="flex w-full flex-wrap items-baseline gap-x-2 text-left"
                onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}
              >
                <span className="text-xs tabular-nums text-slate-500">
                  {new Date(r.createdAt).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}
                </span>
                <span className="text-sm font-medium text-slate-900">{r.actorName ?? "Bilinmiyor"}</span>
                <span
                  className={`text-sm ${
                    r.action.startsWith("delete") ? "text-red-700" : r.action.startsWith("create") ? "text-emerald-700" : "text-slate-700"
                  }`}
                >
                  {AUDIT_ACTION_LABELS[r.action] ?? r.action}
                </span>
                <span className="text-sm text-slate-700">{AUDIT_MODEL_LABELS[r.model] ?? r.model}</span>
                {hasChanges ? <span className="ml-auto text-xs text-slate-400">{open[r.id] ? "Gizle" : "Ayrıntı"}</span> : null}
              </button>
              {open[r.id] ? (
                <div className="mt-1">
                  <Changes row={r} />
                  <div className="mt-1 text-[11px] text-slate-400">
                    {r.recordId ? `Kayıt: ${r.recordId}` : ""}
                    {r.ip ? ` · IP: ${r.ip}` : ""}
                    {r.path ? ` · ${r.path}` : ""}
                  </div>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Yükleniyor…
        </div>
      ) : cursor ? (
        <Button variant="outline" size="sm" onClick={() => void load(cursor)}>
          Daha eski kayıtlar
        </Button>
      ) : null}
    </div>
  )
}
