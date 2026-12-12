"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { notify } from "@/lib/notify"
import { api, errorMessage, Field, inputClass, WalletShell, type WalletOverview } from "../shared"

export default function AyarlarPage() {
  return (
    <WalletShell title="Kartlı ödeme ayarları">
      {({ overview, reload }) =>
        overview.canEditSettings ? (
          <SettingsForm overview={overview} onSaved={reload} />
        ) : (
          <p className="text-sm text-slate-500">Bu ayarları kurucu ve sistem yöneticisi değiştirebilir.</p>
        )
      }
    </WalletShell>
  )
}

function SettingsForm({ overview, onSaved }: { overview: WalletOverview; onSaved: () => Promise<void> }) {
  const s = overview.settings
  const [threshold, setThreshold] = useState(String(s.manualTopUpApprovalThreshold))
  const [max, setMax] = useState(String(s.manualTopUpMax))
  const [offline, setOffline] = useState(String(s.offlineDailyCap))
  const [busy, setBusy] = useState(false)

  const save = async (body: Record<string, unknown>, message: string) => {
    setBusy(true)
    try {
      await api("/api/wallet/settings", { method: "PUT", body })
      notify(message, "success")
      await onSaved()
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }
  const num = (v: string) => Number(v.replace(/\./g, "").replace(",", "."))

  return (
    <div className="max-w-xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-semibold text-slate-900">Modül durumu</h3>
        <p className="mt-1 text-sm text-slate-600">
          {s.enabled
            ? "Açık: yetkili personel menüde görür, yükleme ve kart işlemleri kaydedilir."
            : "Kapalı: menüde yalnızca sistem yöneticisi görür; para hareket ettiren işlemler kaydedilmez."}
        </p>
        <Button
          className="mt-3"
          variant={s.enabled ? "outline" : "default"}
          disabled={busy}
          onClick={() => {
            if (!s.enabled && !window.confirm("Modül kullanıma açılsın mı? Öğrenci işleri bakiye yüklemeye başlayabilir.")) return
            void save({ enabled: !s.enabled }, s.enabled ? "Modül kapatıldı." : "Modül kullanıma açıldı.")
          }}
        >
          {s.enabled ? "Modülü kapat" : "Modülü kullanıma aç"}
        </Button>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-semibold text-slate-900">Tutar sınırları (₺)</h3>
        <Field label="Onay sınırı" hint="Bu tutarın üstündeki elle yükleme, onay yetkisi olmayan personelde ikinci bir yetkilinin onayına düşer.">
          <input className={inputClass} inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        </Field>
        <Field label="Tek seferde en fazla elle yükleme" hint="Yanlış yazıma karşı (ör. 25000 yerine 250000).">
          <input className={inputClass} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} />
        </Field>
        <Field label="İnternetsiz kasada öğrenci başına günlük tavan" hint="Kasa bağlantısı koptuğunda öğrenci başına en fazla bu kadar harcanabilir.">
          <input className={inputClass} inputMode="decimal" value={offline} onChange={(e) => setOffline(e.target.value)} />
        </Field>
        <Button
          disabled={busy}
          onClick={() =>
            void save(
              { manualTopUpApprovalThreshold: num(threshold), manualTopUpMax: num(max), offlineDailyCap: num(offline) },
              "Ayarlar kaydedildi."
            )
          }
        >
          Kaydet
        </Button>
      </div>
    </div>
  )
}
