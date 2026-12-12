"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { useToast } from "@/components/ui/toast"

type SmsSettings = { enabled: boolean; dailyLimit: number; purposes: { devamsizlik: boolean; duyuru: boolean; test: boolean } }
type SmsLog = { id: string; phoneMasked: string; message: string; purpose: string; status: string; error: string | null; createdAt: string }
type Data = { settings: SmsSettings; providerConfigured: boolean; sentToday: number; logs: SmsLog[] }

const STATUS: Record<string, string> = {
  sent: "Gönderildi",
  failed: "Hata",
  disabled: "Gönderilmedi (SMS kapalı)",
  limit: "Gönderilmedi (günlük sınır)",
}
const PURPOSE: Record<string, string> = { devamsizlik: "Devamsızlık", duyuru: "Duyuru", test: "Deneme" }

export default function SmsSettingsPage() {
  const { success, error: showError } = useToast()
  const [data, setData] = useState<Data | null>(null)
  const [form, setForm] = useState<SmsSettings | null>(null)
  const [phone, setPhone] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    const res = await fetch("/api/settings/sms", { headers: staffAuthHeaders(), cache: "no-store" })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      setError(json.error || "Ayarlar alınamadı")
      return
    }
    setData(json)
    setForm(json.settings)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function save() {
    if (!form) return
    setBusy(true)
    const res = await fetch("/api/settings/sms", {
      method: "PUT",
      headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(form),
    })
    setBusy(false)
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return showError(json.error || "Kaydedilemedi")
    success("SMS ayarları kaydedildi")
    void load()
  }

  async function test() {
    setBusy(true)
    const res = await fetch("/api/settings/sms", {
      method: "POST",
      headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    })
    setBusy(false)
    const json = await res.json().catch(() => ({}))
    if (json.status === "sent") success("Deneme SMS'i gönderildi")
    else showError([STATUS[json.status], json.error].filter(Boolean).join(": ") || "Gönderilemedi")
    void load()
  }

  if (error) return <p className="p-6 text-sm text-red-600">{error}</p>
  if (!data || !form) return <p className="p-6 text-sm text-slate-500">Yükleniyor…</p>

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">SMS</h1>
        <p className="text-sm text-slate-500">Veliye kritik durumlarda SMS gönderimi (Netgsm).</p>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Durum</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {data.providerConfigured ? (
            <p className="text-emerald-700">Netgsm hesabı tanımlı.</p>
          ) : (
            <p className="rounded-md bg-amber-50 p-3 text-amber-900">
              Netgsm hesabı tanımlı değil. Vercel ortam değişkenlerine NETGSM_USERCODE, NETGSM_PASSWORD ve NETGSM_HEADER
              eklenene kadar hiçbir SMS gönderilmez; yalnızca kayıt tutulur.
            </p>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
            SMS gönderimi açık
          </label>
          <div className="pl-6 space-y-1">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.purposes.devamsizlik}
                onChange={(e) => setForm({ ...form, purposes: { ...form.purposes, devamsizlik: e.target.checked } })}
              />
              Devamsızlık bildirimi
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.purposes.duyuru}
                onChange={(e) => setForm({ ...form, purposes: { ...form.purposes, duyuru: e.target.checked } })}
              />
              Duyurular
            </label>
          </div>
          <label className="flex items-center gap-2">
            Günlük üst sınır
            <Input
              type="number"
              className="w-28"
              value={form.dailyLimit}
              onChange={(e) => setForm({ ...form, dailyLimit: Number(e.target.value) })}
            />
            <span className="text-slate-500">bugün gönderilen: {data.sentToday}</span>
          </label>
          <Button onClick={() => void save()} disabled={busy}>
            Kaydet
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Deneme gönderimi</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Input placeholder="05xx xxx xx xx" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-48" />
          <Button variant="outline" onClick={() => void test()} disabled={busy || !phone}>
            Deneme SMS&apos;i gönder
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Son gönderimler</CardTitle>
        </CardHeader>
        <CardContent>
          {data.logs.length === 0 ? (
            <p className="text-sm text-slate-500">Henüz kayıt yok.</p>
          ) : (
            <ul className="divide-y text-sm">
              {data.logs.map((l) => (
                <li key={l.id} className="py-2">
                  <div className="flex flex-wrap gap-x-2">
                    <span className="tabular-nums text-slate-500">
                      {new Date(l.createdAt).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}
                    </span>
                    <span>{l.phoneMasked}</span>
                    <span className="text-slate-500">{PURPOSE[l.purpose] ?? l.purpose}</span>
                    <span className={l.status === "sent" ? "text-emerald-700" : l.status === "failed" ? "text-red-700" : "text-slate-500"}>
                      {STATUS[l.status] ?? l.status}
                    </span>
                  </div>
                  <div className="text-slate-700">{l.message}</div>
                  {l.error ? <div className="text-xs text-red-600">{l.error}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
