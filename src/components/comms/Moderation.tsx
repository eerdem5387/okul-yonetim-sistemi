"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { notify } from "@/lib/notify"
import { askConfirm } from "./ask-confirm"
import { formatCommsDate } from "@/lib/comms/labels"
import { commsApi, ConfirmDialog, EmptyState, Spinner } from "./shared"

const REASONS = ["Hakaret veya küfür", "Taciz veya tehdit", "Uygunsuz içerik", "Kişisel bilgi paylaşımı", "Spam", "Diğer"]

/** Mesaj şikâyeti ve gönderen engelleme */
export function MessageActionsDialog({
  message,
  onClose,
  onBlocked,
}: {
  message: { id: string; senderName: string; canBlock: boolean } | null
  onClose: () => void
  onBlocked: () => void
}) {
  const [reason, setReason] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
      setReason("")
      setNote("")
      onClose()
    } catch (e) {
      notify(e instanceof Error ? e.message : "İşlem tamamlanamadı")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={Boolean(message)} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Şikâyet et veya engelle</DialogTitle>
          <DialogDescription>
            Şikâyetiniz okul yönetimine iletilir ve en geç 24 saat içinde incelenir. Gönderen kişi bunu görmez.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {REASONS.map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm">
              <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} /> {r}
            </label>
          ))}
          <textarea
            className="min-h-[4rem] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            placeholder="Açıklama (isteğe bağlı)"
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <Button
          disabled={!reason || busy}
          onClick={() =>
            void (async () => {
              if (!(await askConfirm({ title: "Şikâyet gönderilsin mi?", description: "Mesaj okul yönetimine iletilir. Emin misiniz?" }))) return
              await run(async () => {
              await commsApi("/api/comms/reports", { method: "POST", body: { messageId: message?.id, reason, note } })
              notify("Şikâyetiniz okul yönetimine iletildi")
              })
            })()
          }
        >
          Şikâyet et
        </Button>
        {message?.canBlock ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void (async () => {
                if (!(await askConfirm({ title: `${message.senderName} engellensin mi?`, description: "Bu kişinin sohbet mesajlarını görmez, bildirimlerini almazsınız. Emin misiniz?", tone: "danger" }))) return
                await run(async () => {
                await commsApi("/api/comms/blocks", { method: "POST", body: { messageId: message.id } })
                notify(`${message.senderName} engellendi. Mesajlarını artık görmezsiniz.`)
                onBlocked()
                })
              })()
            }
          >
            {message.senderName} kişisini engelle
          </Button>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Engellenen kişiler */
export function BlockedDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const [rows, setRows] = useState<{ key: string; name: string }[] | null>(null)
  const load = useCallback(
    () =>
      commsApi<{ blocks: { key: string; name: string }[] }>("/api/comms/blocks")
        .then((j) => setRows(j.blocks))
        .catch((e) => notify(e instanceof Error ? e.message : "Liste yüklenemedi")),
    []
  )
  useEffect(() => {
    if (open) void load()
  }, [open, load])

  const unblock = async (key: string) => {
    if (!(await askConfirm({ title: "Engel kaldırılsın mı?", description: "Bu kişinin mesajlarını yeniden görürsünüz. Emin misiniz?" }))) return
    try {
      await commsApi(`/api/comms/blocks?key=${encodeURIComponent(key)}`, { method: "DELETE" })
      await load()
      onChanged()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Engel kaldırılamadı")
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Engellenen kişiler</DialogTitle>
          <DialogDescription>Engellediğiniz kişilerin sohbet mesajlarını görmez, bildirimlerini almazsınız.</DialogDescription>
        </DialogHeader>
        {!rows ? <Spinner /> : null}
        {rows?.length === 0 ? <p className="text-sm text-slate-500">Engellediğiniz kimse yok.</p> : null}
        {rows?.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-2 text-sm">
            <span>{r.name}</span>
            <Button size="sm" variant="outline" onClick={() => void unblock(r.key)}>
              Engeli kaldır
            </Button>
          </div>
        ))}
      </DialogContent>
    </Dialog>
  )
}

type Report = {
  id: string
  groupTitle: string
  reporterName: string
  senderName: string
  reason: string
  note: string | null
  messageBody: string
  attachmentUrl: string | null
  attachmentName: string | null
  outcome: string | null
  resolvedByName: string | null
  resolvedAt: string | null
  createdAt: string
}

/** Yönetim: mesaj şikâyetleri */
export function ReportsPanel({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<Report[] | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const load = useCallback(
    () =>
      commsApi<{ reports: Report[] }>("/api/comms/reports")
        .then((j) => setRows(j.reports))
        .catch((e) => {
          notify(e instanceof Error ? e.message : "Şikâyetler yüklenemedi")
          setRows([])
        }),
    []
  )
  useEffect(() => {
    void load()
  }, [load])

  const resolve = async (id: string, outcome: "REMOVED" | "DISMISSED") => {
    // Kaldırma kendi penceresinde sorulur
    if (outcome === "DISMISSED" && !(await askConfirm({ title: "Mesaj yerinde bırakılsın mı?", description: "Şikâyet kapatılır, mesaj sohbette kalır. Emin misiniz?" }))) return
    try {
      await commsApi(`/api/comms/reports/${id}`, { method: "PATCH", body: { outcome } })
      notify(outcome === "REMOVED" ? "Mesaj kaldırıldı" : "Şikâyet kapatıldı")
    } catch (e) {
      notify(e instanceof Error ? e.message : "İşlem tamamlanamadı")
    }
    setRemoving(null)
    await load()
    onChanged()
  }

  if (!rows) return <Spinner />
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">
      {rows.length === 0 ? <EmptyState title="Şikâyet yok" hint="Sohbette şikâyet edilen mesajlar burada görünür." /> : null}
      {rows.map((r) => (
        <div key={r.id} className={`rounded-xl border bg-white p-4 ${r.resolvedAt ? "border-slate-200 opacity-70" : "border-red-200"}`}>
          <p className="text-sm font-semibold text-slate-900">
            {r.reason} · {r.groupTitle}
          </p>
          <p className="text-xs text-slate-500">
            Yazan: {r.senderName} · Şikâyet eden: {r.reporterName} · {formatCommsDate(r.createdAt)}
          </p>
          {r.messageBody ? <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{r.messageBody}</p> : null}
          {r.attachmentUrl && r.outcome !== "REMOVED" ? (
            <a className="mt-1 block text-sm text-blue-700 underline" href={r.attachmentUrl} target="_blank" rel="noopener noreferrer">
              {r.attachmentName || "Ek"}
            </a>
          ) : null}
          {r.note ? <p className="mt-2 text-sm text-slate-700">Not: {r.note}</p> : null}
          {r.resolvedAt ? (
            <p className="mt-2 text-xs text-slate-500">
              {r.outcome === "REMOVED" ? "Mesaj kaldırıldı" : "Mesaj yerinde bırakıldı"} · {r.resolvedByName} · {formatCommsDate(r.resolvedAt)}
            </p>
          ) : (
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="destructive" onClick={() => setRemoving(r.id)}>
                Mesajı kaldır
              </Button>
              <Button size="sm" variant="outline" onClick={() => void resolve(r.id, "DISMISSED")}>
                Yerinde bırak
              </Button>
            </div>
          )}
        </div>
      ))}
      <ConfirmDialog
        open={Boolean(removing)}
        title="Mesaj kaldırılsın mı?"
        description="Mesaj ve eki herkes için kalıcı olarak silinir."
        confirmLabel="Kaldır"
        destructive
        onCancel={() => setRemoving(null)}
        onConfirm={() => (removing ? resolve(removing, "REMOVED") : undefined)}
      />
    </div>
  )
}
