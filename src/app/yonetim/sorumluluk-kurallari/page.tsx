"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { useToast } from "@/components/ui/toast"
import {
  COUNSELOR_RULES,
  DUTY_PARAM_LABELS,
  DUTY_RULE_HINTS,
  DUTY_RULE_LABELS,
  TEACHER_RULES,
  type DutyRuleKey,
  type DutyRulesSettings,
} from "@/lib/duties/rules"

type Preview = {
  mode: string
  day: string
  staffCount: number
  reminders: number
  messages: Array<{ staffIds: string[]; title: string; message: string; priority: string }>
  skipped?: string
}

export default function DutyRulesPage() {
  const { success, error: showError } = useToast()
  const [rules, setRules] = useState<DutyRulesSettings | null>(null)
  const [defaults, setDefaults] = useState<DutyRulesSettings | null>(null)
  const [trackingSince, setTrackingSince] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [previewing, setPreviewing] = useState<"" | "evening" | "morning">("")

  const load = useCallback(async () => {
    const res = await fetch("/api/duties/rules", { headers: staffAuthHeaders(), cache: "no-store" })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return setError(json.error || "Ayarlar alınamadı")
    setRules(json.rules)
    setDefaults(json.defaults)
    setTrackingSince(json.trackingSince)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function patch(rule: DutyRuleKey, change: Partial<DutyRulesSettings[DutyRuleKey]>) {
    setRules((r) => (r ? { ...r, [rule]: { ...r[rule], ...change } } : r))
  }

  async function save() {
    if (!rules) return
    setBusy(true)
    const res = await fetch("/api/duties/rules", {
      method: "PUT",
      headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ rules }),
    })
    setBusy(false)
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return showError(json.error || "Kaydedilemedi")
    setRules(json.rules)
    success("Sorumluluk kuralları kaydedildi")
  }

  async function runPreview(mode: "evening" | "morning") {
    setPreviewing(mode)
    setPreview(null)
    const res = await fetch(`/api/cron/duties?dryRun=1&mode=${mode}`, { headers: staffAuthHeaders(), cache: "no-store" })
    setPreviewing("")
    const json = await res.json().catch(() => ({}))
    if (!res.ok) return showError(json.error || "Önizleme alınamadı")
    setPreview(json)
  }

  if (error) return <div className="p-6 text-sm text-red-700">{error}</div>
  if (!rules || !defaults) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
      </div>
    )
  }

  const section = (title: string, keys: readonly DutyRuleKey[]) => (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      {keys.map((key) => {
        const r = rules[key]
        return (
          <Card key={key} className={r.enabled ? "" : "opacity-70"}>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base">{DUTY_RULE_LABELS[key]}</CardTitle>
                  <p className="mt-1 text-sm text-slate-500">{DUTY_RULE_HINTS[key]}</p>
                </div>
                <label className="inline-flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={r.enabled} onChange={(e) => patch(key, { enabled: e.target.checked })} />
                  Takip et
                </label>
              </div>
            </CardHeader>
            {r.enabled && (
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={r.remind} onChange={(e) => patch(key, { remind: e.target.checked })} />
                    Kişiye hatırlat
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={r.escalate} onChange={(e) => patch(key, { escalate: e.target.checked })} />
                    Kritik olunca yöneticiye bildir
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {Object.keys(defaults[key].params).map((p) => (
                    <label key={p} className="block text-sm">
                      <span className="mb-1 block text-slate-600">{DUTY_PARAM_LABELS[p] ?? p}</span>
                      <Input
                        type="number"
                        min={0}
                        value={r.params[p] ?? ""}
                        onChange={(e) => patch(key, { params: { ...r.params, [p]: Number(e.target.value) } })}
                        className="max-w-[10rem]"
                      />
                    </label>
                  ))}
                </div>
              </CardContent>
            )}
          </Card>
        )
      })}
    </div>
  )

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Sorumluluk Kuralları</h1>
        <p className="mt-1 text-sm text-slate-500">
          Sistem her hafta içi akşam 17:30&apos;da öğretmen ve rehberlik sorumluluklarını hesaplar, günlük kaydı tutar ve eksikleri
          hatırlatır; sabah 07:30&apos;da kişiye özet gönderir, pazartesi yöneticilere haftalık özet gider. Aynı eksik için hatırlatma bir
          kez gönderilir.
        </p>
        {trackingSince && (
          <p className="mt-1 text-sm text-slate-500">
            Takip başlangıcı: {new Date(`${trackingSince}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
          </p>
        )}
      </div>

      {section("Öğretmen", TEACHER_RULES)}
      {section("Rehberlik", COUNSELOR_RULES)}

      <div className="sticky bottom-4 flex justify-end">
        <Button onClick={save} disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Kaydet
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bugün gidecek hatırlatmalar (önizleme)</CardTitle>
          <p className="text-sm text-slate-500">Kayıtlı kurallarla hesaplanır; hiçbir bildirim gönderilmez.</p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={!!previewing} onClick={() => runPreview("evening")}>
              {previewing === "evening" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Akşam hatırlatmaları
            </Button>
            <Button variant="outline" size="sm" disabled={!!previewing} onClick={() => runPreview("morning")}>
              {previewing === "morning" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sabah özeti
            </Button>
          </div>
          {previewing && <p className="text-sm text-slate-500">Tüm personel hesaplanıyor, yarım dakika sürebilir…</p>}
          {preview && (
            <div className="space-y-2">
              <p className="text-sm text-slate-700">
                {preview.skipped
                  ? `Bugün çalışmaz: ${preview.skipped}.`
                  : `${preview.staffCount} personel hesaplandı · ${preview.messages.length} bildirim gidecek`}
              </p>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                {preview.messages.map((m, i) => (
                  <li key={i} className="px-3 py-2 text-sm">
                    <p className="font-medium text-slate-900">
                      {m.title}
                      <span className="ml-2 text-xs font-normal text-slate-500">
                        {m.staffIds.length > 1 ? `${m.staffIds.length} yöneticiye` : "1 kişiye"}
                        {m.priority === "HIGH" ? " · öncelikli" : ""}
                      </span>
                    </p>
                    <p className="whitespace-pre-line text-slate-600">{m.message}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
