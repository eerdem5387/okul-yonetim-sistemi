"use client"

import { askConfirm } from "@/components/comms/ask-confirm"
import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { notify } from "@/lib/notify"
import { TopUpsTable, type TopUpListRow } from "../topups-table"
import { api, errorMessage, formatTL, WalletShell, type WalletOverview } from "../shared"

export default function OnayPage() {
  return (
    <WalletShell
      title="Onay bekleyen yüklemeler"
      description="Onay sınırının üstündeki elle yüklemeler, ikinci bir yetkili onaylayınca bakiyeye geçer. Kendi yaptığınız yüklemeyi onaylayamazsınız."
    >
      {({ overview, can, reload }) =>
        can("wallet.approve") ? <Pending overview={overview} onChanged={reload} /> : <p className="text-sm text-slate-500">Bu ekran için onay yetkisi gerekir.</p>
      }
    </WalletShell>
  )
}

function Pending({ overview, onChanged }: { overview: WalletOverview; onChanged: () => Promise<void> }) {
  const [rows, setRows] = useState<TopUpListRow[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      setRows((await api<{ topUps: TopUpListRow[] }>("/api/wallet/topups?status=AWAITING_APPROVAL")).topUps)
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const act = async (row: TopUpListRow, kind: "approve" | "reject") => {
    let reason: string | null = null
    if (kind === "reject") {
      reason = window.prompt(`Makbuz ${row.receiptNo} reddedilsin. Gerekçe:`)
      if (!reason?.trim()) return
    } else if (!(await askConfirm({ title: "Yükleme onaylansın mı?", description: `${formatTL(row.amountKurus)} öğrencinin bakiyesine geçecek. Emin misiniz?`, tone: "success" }))) return
    setBusy(row.id)
    try {
      if (kind === "approve") await api(`/api/wallet/topups/${row.id}/approve`, { method: "POST" })
      else await api(`/api/wallet/topups/${row.id}/void`, { method: "POST", body: { reason } })
      notify(kind === "approve" ? `${formatTL(row.amountKurus)} onaylandı, bakiyeye geçti.` : "Yükleme reddedildi.", "success")
      await Promise.all([load(), onChanged()])
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setBusy(null)
    }
  }

  if (!rows) return <p className="text-sm text-slate-500">Yükleniyor…</p>
  return (
    <TopUpsTable
      rows={rows}
      actions={(row) => (
        <span className="inline-flex gap-2">
          <Button
            size="sm"
            onClick={() => void act(row, "approve")}
            disabled={busy === row.id || row.staffId === overview.staffId}
            title={row.staffId === overview.staffId ? "Kendi yüklemenizi onaylayamazsınız" : undefined}
          >
            Onayla
          </Button>
          <Button size="sm" variant="outline" onClick={() => void act(row, "reject")} disabled={busy === row.id}>
            Reddet
          </Button>
        </span>
      )}
    />
  )
}
