"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { AuditLogList, type AuditFilters } from "@/components/audit/AuditLogList"
import { AUDIT_MODEL_LABELS } from "@/lib/audit/labels"

const selectClass = "h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"

export default function IslemGecmisiPage() {
  const [draft, setDraft] = useState<AuditFilters>({})
  const [filters, setFilters] = useState<AuditFilters>({})
  const set = (k: keyof AuditFilters, v: string) => setDraft((d) => ({ ...d, [k]: v || undefined }))

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">İşlem Geçmişi</h1>
        <p className="text-sm text-slate-500">
          Öğrenci, kayıt, sözleşme, finans, personel, yetki, sınav ve yoklama kayıtlarında kimin ne zaman neyi
          değiştirdiği. Kayıtlar 2 yıl saklanır.
        </p>
      </div>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Süz</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault()
              setFilters(draft)
            }}
          >
            <Input placeholder="Kişi adı" value={draft.q ?? ""} onChange={(e) => set("q", e.target.value)} />
            <select className={selectClass} value={draft.model ?? ""} onChange={(e) => set("model", e.target.value)}>
              <option value="">Tüm kayıt türleri</option>
              {Object.entries(AUDIT_MODEL_LABELS)
                .sort((a, b) => a[1].localeCompare(b[1], "tr"))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
            <select className={selectClass} value={draft.action ?? ""} onChange={(e) => set("action", e.target.value)}>
              <option value="">Tüm işlemler</option>
              <option value="create">Ekleme</option>
              <option value="update">Değişiklik</option>
              <option value="delete">Silme</option>
            </select>
            <Input type="date" value={draft.from ?? ""} onChange={(e) => set("from", e.target.value)} aria-label="Başlangıç" />
            <div className="flex gap-2">
              <Input type="date" value={draft.to ?? ""} onChange={(e) => set("to", e.target.value)} aria-label="Bitiş" />
              <button type="submit" className="rounded-md bg-slate-900 px-3 text-sm font-medium text-white">
                Süz
              </button>
            </div>
          </form>
        </CardContent>
      </Card>
      <AuditLogList filters={filters} emptyText="Bu süzgece uyan kayıt yok." />
    </div>
  )
}
