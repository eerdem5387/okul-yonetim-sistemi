"use client"

import { useEffect, useState } from "react"
import { Lock, LockOpen, Loader2 } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"

/**
 * Veli / herkese açık kulüp seçimini açıp kapatır (Kulüp Yönetimi düzenleme yetkisi gerekir).
 * Kapalıyken veliler kulüpleri yalnızca görür; personelin üyelik işlemleri etkilenmez.
 */
export function ClubSelectionToggle() {
  const [open, setOpen] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch("/api/settings/club-selection", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setOpen(data?.settings?.parentSelectionOpen === true))
      .catch(() => setOpen(null))
  }, [])

  const toggle = async () => {
    if (open === null) return
    const next = !open
    const question = next
      ? "Veli kulüp seçimi açılsın mı? Veliler öğrencilerini kulüplere ekleyip kulüplerden çıkarabilecek."
      : "Veli kulüp seçimi kapatılsın mı? Veliler kulüpleri yalnızca görüntüleyebilecek."
    if (!confirm(question)) return
    setSaving(true)
    try {
      const res = await fetch("/api/settings/club-selection", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentSelectionOpen: next }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Ayar kaydedilemedi")
      setOpen(data.settings?.parentSelectionOpen === true)
      notify(next ? "Veli kulüp seçimi açıldı" : "Veli kulüp seçimi kapatıldı", "success")
    } catch (e) {
      notify(e instanceof Error ? e.message : "Ayar kaydedilemedi", "error")
    } finally {
      setSaving(false)
    }
  }

  if (open === null) return null

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between",
        open ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"
      )}
    >
      <div className="flex items-start gap-2.5">
        {open ? <LockOpen className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /> : <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />}
        <div>
          <p className="text-sm font-semibold text-slate-900">
            Veli kulüp seçimi {open ? "açık" : "kapalı"}
          </p>
          <p className="text-xs text-slate-600">
            {open
              ? "Veliler ve TC ile kulüp seçimi sayfası öğrencileri kulüplere ekleyip çıkarabilir."
              : "Veliler kulüpleri yalnızca görüntüler; değişiklikleri okul yönetimi yapar."}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={toggle}
        disabled={saving}
        className={cn(
          "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors disabled:opacity-60",
          open
            ? "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
            : "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
        )}
      >
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {open ? "Seçimi kapat" : "Seçimi aç"}
      </button>
    </div>
  )
}
