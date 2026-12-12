"use client"

import { useCallback, useEffect, useState } from "react"
import { Monitor, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { notify } from "@/lib/notify"
import { api, errorMessage, Field, formatDateTime, inputClass, StatusPill, WalletShell, type SalePointDto } from "../shared"

type TerminalRow = {
  id: string
  name: string
  salePoint: { id: string; name: string }
  paired: boolean
  pairedAt: string | null
  pairingPending: boolean
  pairingExpiresAt: string | null
  lastSeenAt: string | null
  appVersion: string | null
  isActive: boolean
}

export default function KasalarPage() {
  return (
    <WalletShell
      title="Kasa bilgisayarları"
      description="Kantin, kafeterya ve oyun salonundaki bilgisayarları alana bağlayın. Masaüstü uygulamasında Ayarlar → Kasa modu bölümüne buradaki kodu girin."
    >
      {({ overview, can }) =>
        can("wallet.approve") ? <Terminals salePoints={overview.salePoints} /> : <p className="text-sm text-slate-500">Bu ekran için onay yetkisi gerekir.</p>
      }
    </WalletShell>
  )
}

function Terminals({ salePoints }: { salePoints: SalePointDto[] }) {
  const [rows, setRows] = useState<TerminalRow[] | null>(null)
  const [name, setName] = useState("")
  const [salePointId, setSalePointId] = useState(salePoints[0]?.id ?? "")
  const [code, setCode] = useState<{ terminal: string; code: string; expiresAt: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setRows((await api<{ terminals: TerminalRow[] }>("/api/wallet/terminals")).terminals)
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const create = async () => {
    setBusy(true)
    try {
      const r = await api<{ code: string; expiresAt: string }>("/api/wallet/terminals", { method: "POST", body: { name, salePointId } })
      setCode({ terminal: name, ...r })
      setName("")
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setBusy(false)
    }
  }

  const act = async (row: TerminalRow, action: "code" | "unpair" | "deactivate" | "activate") => {
    if (action === "code" && row.paired && !window.confirm(`${row.name} için yeni kod üretilsin mi? Şu an bağlı bilgisayar kasadan çıkar.`)) return
    if (action === "unpair" && !window.confirm(`${row.name} eşleştirmesi kaldırılsın mı? Bilgisayar kasa olarak çalışmayı bırakır.`)) return
    try {
      const r = await api<{ code?: string; expiresAt?: string }>(`/api/wallet/terminals/${row.id}`, { method: "POST", body: { action } })
      if (r.code && r.expiresAt) setCode({ terminal: row.name, code: r.code, expiresAt: r.expiresAt })
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }

  return (
    <div className="space-y-5">
      {code ? (
        <div className="max-w-xl rounded-xl border-2 border-blue-300 bg-blue-50 p-5">
          <div className="text-sm text-blue-900">{code.terminal} eşleştirme kodu</div>
          <div className="mt-1 font-mono text-4xl font-bold tracking-widest text-blue-950">{code.code}</div>
          <p className="mt-2 text-sm text-blue-900">
            Kod tek kullanımlıktır ve {formatDateTime(code.expiresAt)} saatine kadar geçerlidir. Bu ekrandan ayrılınca tekrar gösterilmez;
            gerekirse yeni kod üretin.
          </p>
          <button className="mt-2 text-sm text-blue-800 underline" onClick={() => setCode(null)}>
            Kapat
          </button>
        </div>
      ) : null}

      <div className="flex max-w-2xl flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="w-48">
          <Field label="Alan">
            <select className={inputClass} value={salePointId} onChange={(e) => setSalePointId(e.target.value)}>
              {salePoints.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="min-w-[200px] flex-1">
          <Field label="Bilgisayar adı">
            <input className={inputClass} placeholder="ör. Kantin kasa 1" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        </div>
        <Button onClick={() => void create()} disabled={busy || !name.trim() || !salePointId}>
          <Plus className="mr-1 h-4 w-4" /> Kasa ekle
        </Button>
      </div>

      {!rows ? (
        <p className="text-sm text-slate-500">Yükleniyor…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500">Henüz kasa bilgisayarı yok.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((t) => (
            <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Monitor className="h-5 w-5 text-slate-500" />
                  <div>
                    <div className="font-medium text-slate-900">{t.name}</div>
                    <div className="text-xs text-slate-500">{t.salePoint.name}</div>
                  </div>
                </div>
                {!t.isActive ? (
                  <StatusPill tone="slate">Devre dışı</StatusPill>
                ) : t.paired ? (
                  <StatusPill tone="green">Bağlı</StatusPill>
                ) : t.pairingPending ? (
                  <StatusPill tone="amber">Kod bekleniyor</StatusPill>
                ) : (
                  <StatusPill tone="red">Bağlı değil</StatusPill>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {t.lastSeenAt ? `Son bağlantı ${formatDateTime(t.lastSeenAt)}` : "Henüz bağlanmadı"}
                {t.appVersion ? ` · sürüm ${t.appVersion}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium">
                <button className="text-blue-700 hover:underline" onClick={() => void act(t, "code")}>
                  {t.paired ? "Yeni kod (bilgisayar değişti)" : "Kod üret"}
                </button>
                {t.paired ? (
                  <button className="text-red-700 hover:underline" onClick={() => void act(t, "unpair")}>
                    Eşleştirmeyi kaldır
                  </button>
                ) : null}
                <button className="text-slate-600 hover:underline" onClick={() => void act(t, t.isActive ? "deactivate" : "activate")}>
                  {t.isActive ? "Devre dışı bırak" : "Etkinleştir"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
