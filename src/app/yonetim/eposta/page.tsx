"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { useToast } from "@/components/ui/toast"

type Settings = { enabled: boolean; officialNotices: boolean }
type Log = {
  id: string
  toAddress: string
  subject: string
  purpose: string
  status: string
  attempts: number
  error: string | null
  createdAt: string
  sentAt: string | null
}
type Data = {
  settings: Settings
  provider: { host: string; from: string } | null
  sentToday: number
  failedRecent: number
  activeStaff: number
  missing: { id: string; name: string; email: string | null }[]
  logs: Log[]
}

const STATUS: Record<string, { label: string; cls: string }> = {
  sent: { label: "Gönderildi", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  pending: { label: "Sırada", cls: "bg-slate-100 text-slate-700 ring-slate-200" },
  failed: { label: "Gönderilemedi", cls: "bg-red-50 text-red-800 ring-red-200" },
  disabled: { label: "SMTP kapalı", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  no_address: { label: "Adres yok", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
}
const PURPOSE: Record<string, string> = { resmi_ileti: "Resmi ileti", test: "Deneme" }

function when(v: string) {
  return new Date(v).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
}

export default function EmailSettingsPage() {
  const { success, error: showError } = useToast()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState<"" | "save" | "test">("")

  const load = useCallback(async () => {
    const res = await fetch("/api/settings/email", { headers: staffAuthHeaders(), cache: "no-store" })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return setError(json.error || "Ayarlar alınamadı")
    setData(json)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function save(next: Settings) {
    setBusy("save")
    const res = await fetch("/api/settings/email", {
      method: "PUT",
      headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(next),
    })
    setBusy("")
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return showError(json.error || "Kaydedilemedi")
    success("E-posta ayarları kaydedildi")
    void load()
  }

  async function test() {
    setBusy("test")
    const res = await fetch("/api/settings/email", { method: "POST", headers: staffAuthHeaders() })
    setBusy("")
    const json = await res.json().catch(() => ({}))
    if (!res.ok) showError(json.error || "Gönderilemedi")
    else success(`Deneme e-postası gönderildi: ${json.to}`)
    void load()
  }

  if (error) return <div className="p-6 text-sm text-red-700">{error}</div>
  if (!data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
      </div>
    )
  }
  const s = data.settings

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">E-posta</h1>
        <p className="mt-1 text-sm text-slate-500">
          İhtar, talimat ve personel duyuruları uygulamaya düştüğü anda alıcının personel kaydındaki e-posta adresine de gönderilir.
          Her gönderim, sunucunun verdiği ileti numarasıyla birlikte kayıt altına alınır.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Gönderim sunucusu</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {data.provider ? (
            <p>
              <span className="font-medium text-emerald-700">Tanımlı</span> · {data.provider.from} ({data.provider.host})
            </p>
          ) : (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ring-1 ring-amber-200">
              SMTP tanımlı değil. Vercel&apos;de SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS ortam değişkenleri eklenene kadar
              e-posta gönderilmez; iletiler yine de uygulamada tebliğ edilir.
            </p>
          )}
          <p className="text-slate-600">
            Bugün gönderilen: <strong>{data.sentToday}</strong> · Son 7 günde gönderilemeyen: <strong>{data.failedRecent}</strong>
          </p>
          <Button variant="outline" onClick={test} disabled={busy !== "" || !data.provider}>
            {busy === "test" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Kendime deneme e-postası gönder
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ayarlar</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={s.enabled} disabled={busy !== ""} onChange={(e) => void save({ ...s, enabled: e.target.checked })} />
            E-posta gönderimi açık
          </label>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={s.officialNotices}
              disabled={busy !== "" || !s.enabled}
              onChange={(e) => void save({ ...s, officialNotices: e.target.checked })}
            />
            İhtar, talimat ve duyurular e-posta ile de gönderilsin
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            E-posta adresi eksik personel ({data.missing.length} / {data.activeStaff})
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {data.missing.length === 0 ? (
            <p className="text-emerald-700">Tüm aktif personelin geçerli bir e-posta adresi var.</p>
          ) : (
            <>
              <p className="mb-2 text-slate-600">Bu kişilere resmi iletiler yalnızca uygulamadan ulaşır. Adresleri personel kartından ekleyin.</p>
              <ul className="flex flex-wrap gap-2">
                {data.missing.map((m) => (
                  <li key={m.id}>
                    <Link href={`/personel/${m.id}`} className="inline-block rounded-full bg-slate-100 px-3 py-1 text-slate-800 hover:bg-slate-200">
                      {m.name}
                      {m.email ? <span className="text-red-600"> · geçersiz</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Son gönderimler</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2">Zaman</th>
                <th className="px-4 py-2">Alıcı</th>
                <th className="px-4 py-2">Konu</th>
                <th className="px-4 py-2">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.logs.map((l) => {
                const st = STATUS[l.status] ?? { label: l.status, cls: "bg-slate-100 text-slate-700 ring-slate-200" }
                return (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-500">{when(l.createdAt)}</td>
                    <td className="px-4 py-2">{l.toAddress || "—"}</td>
                    <td className="px-4 py-2">
                      <span className="text-xs text-slate-500">{PURPOSE[l.purpose] ?? l.purpose} · </span>
                      {l.subject}
                    </td>
                    <td className="px-4 py-2">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs ring-1 ${st.cls}`} title={l.error ?? undefined}>
                        {st.label}
                      </span>
                      {l.error && l.status !== "sent" ? <p className="mt-1 max-w-xs truncate text-xs text-slate-500">{l.error}</p> : null}
                    </td>
                  </tr>
                )
              })}
              {data.logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                    Henüz gönderim yok.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  )
}
