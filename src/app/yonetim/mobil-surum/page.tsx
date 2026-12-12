"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { useToast } from "@/components/ui/toast"
import type { MobileVersionSettings, PlatformVersion } from "@/lib/mobile/version"

const PLATFORMS = [
  { key: "ios", title: "iOS (iPhone)", urlHint: "App Store sayfası, ör. https://apps.apple.com/app/id6828342117" },
  { key: "android", title: "Android", urlHint: "APK'nın indirileceği bağlantı" },
] as const

export default function MobileVersionPage() {
  const { success, error: showError } = useToast()
  const [form, setForm] = useState<MobileVersionSettings | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch("/api/settings/mobile-version", { headers: staffAuthHeaders(), cache: "no-store" })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return setError(json.error || "Ayarlar alınamadı")
    setForm(json.settings)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function patch(platform: "ios" | "android", change: Partial<PlatformVersion>) {
    setForm((f) => (f ? { ...f, [platform]: { ...f[platform], ...change } } : f))
  }

  async function save() {
    if (!form) return
    setBusy(true)
    const res = await fetch("/api/settings/mobile-version", {
      method: "PUT",
      headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(form),
    })
    setBusy(false)
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return showError(json.error || "Kaydedilemedi")
    setForm(json.settings)
    success("Mobil sürüm ayarları kaydedildi")
  }

  if (error) return <div className="p-6 text-sm text-red-700">{error}</div>
  if (!form) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Mobil Uygulama Sürümü</h1>
        <p className="mt-1 text-sm text-slate-500">
          Uygulama her açılışta bu ayarları sorar. <strong>En düşük sürüm</strong>ün altındaki uygulama kullanılamaz; kullanıcı
          güncelleme ekranını kapatamaz. <strong>En yeni sürüm</strong>ün altındakilere her açılışta bir kez &quot;yeni sürüm var&quot;
          hatırlatması gösterilir.
        </p>
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          En düşük sürümü yalnızca yeni sürüm mağazada (ya da APK bağlantısında) <strong>yayına girdikten sonra</strong> yükseltin.
          Önce yükseltirseniz kullanıcılar indirebilecekleri bir güncelleme olmadan uygulamayı açamaz.
        </p>
      </div>

      {PLATFORMS.map((p) => (
        <Card key={p.key}>
          <CardHeader>
            <CardTitle className="text-base">{p.title}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600">En düşük sürüm (zorunlu güncelleme)</span>
              <Input
                placeholder="ör. 1.0.11 — boş: zorunluluk yok"
                value={form[p.key].minVersion}
                onChange={(e) => patch(p.key, { minVersion: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600">En yeni sürüm (hatırlatma)</span>
              <Input
                placeholder="ör. 1.0.12 — boş: hatırlatma yok"
                value={form[p.key].latestVersion}
                onChange={(e) => patch(p.key, { latestVersion: e.target.value })}
              />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block text-slate-600">Güncelleme bağlantısı</span>
              <Input placeholder={p.urlHint} value={form[p.key].url} onChange={(e) => patch(p.key, { url: e.target.value })} />
            </label>
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Güncelleme ekranındaki açıklama (isteğe bağlı)</CardTitle>
        </CardHeader>
        <CardContent>
          <textarea
            className="min-h-[80px] w-full rounded-md border border-slate-300 p-2 text-sm"
            placeholder="ör. Yeni sürümde sorumluluk hatırlatmaları ve öğretmen panosu var."
            value={form.message}
            maxLength={500}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
          />
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={save} disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Kaydet
        </Button>
      </div>
    </div>
  )
}
