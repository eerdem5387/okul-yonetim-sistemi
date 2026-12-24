"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Check, Loader2, Plus, Trash2, Undo2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { notify } from "@/lib/notify"
import { askConfirm } from "./ask-confirm"
import { canManageLeavesClient } from "@/components/hr/hr-utils"
import { formatCommsDate, REQUEST_STATUS_LABEL } from "@/lib/comms/labels"
import { analyzeTemplate, formatFills, missingFills, type FillValues } from "@/lib/comms/placeholders"
import { AttachmentList, AttachmentPicker } from "./Attachments"
import { FillForm, TemplateText, TemplateWarnings } from "./TemplateFields"
import { notifyCommsUnreadChanged } from "./unread-events"
import {
  commsApi,
  ConfirmDialog,
  CountBadge,
  deptLabel,
  EmptyState,
  fullName,
  Pill,
  REQUEST_STATUS_BADGE,
  shortTime,
  Spinner,
} from "./shared"
import type { CommsFile, CommsTemplate, RequestStatus, StaffCommsRequest } from "./types"

type StatusFilter = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "ALL"

/**
 * Müdür iki yönlü çalışır: personelin taleplerini yanıtlar, kendi talebini kurucuya iletir.
 * Yalnızca bir yönü olan (kurucu, personel) doğrudan kendi listesini görür.
 */
export function RequestsTabs({
  canApprove,
  canCreate,
  focusId,
  pendingCount,
  decidedCount,
  onChanged,
}: {
  canApprove: boolean
  canCreate: boolean
  focusId?: string | null
  pendingCount: number
  decidedCount: number
  onChanged: () => void
}) {
  const both = canApprove && canCreate
  const [box, setBox] = useState<"incoming" | "mine">(
    !canApprove || (both && !pendingCount && decidedCount > 0) ? "mine" : "incoming"
  )
  const switched = useRef(false)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {both ? (
        <div className="flex gap-1 border-b bg-white px-4 py-2">
          {(["incoming", "mine"] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBox(b)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${
                box === b ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {b === "incoming" ? "Gelen talepler" : "Benim taleplerim"}
              <CountBadge count={b === "incoming" ? pendingCount : decidedCount} tone={b === "incoming" ? "red" : "blue"} />
            </button>
          ))}
        </div>
      ) : null}
      <RequestsPanel
        key={box}
        canApprove={box === "incoming"}
        canCreate={canCreate && box === "mine"}
        toFounder={both}
        focusId={focusId}
        onFocusMissing={() => {
          // Bildirimden açılan talep diğer listedeyse bir kez oraya geçilir
          if (!both || switched.current) return
          switched.current = true
          setBox((b) => (b === "incoming" ? "mine" : "incoming"))
        }}
        onChanged={onChanged}
      />
    </div>
  )
}

function RequestsPanel({
  canApprove,
  canCreate,
  toFounder,
  focusId,
  onFocusMissing,
  onChanged,
}: {
  canApprove: boolean
  canCreate: boolean
  /** Müdürün kendi talebi: kurucuya gider */
  toFounder: boolean
  focusId?: string | null
  onFocusMissing: () => void
  onChanged: () => void
}) {
  const [requests, setRequests] = useState<StaffCommsRequest[] | null>(null)
  const [status, setStatus] = useState<StatusFilter>(canApprove ? "PENDING" : "ALL")
  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(focusId ?? null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState<null | "approve" | "reject">(null)
  const [composeOpen, setComposeOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const j = await commsApi<{ requests: StaffCommsRequest[] }>(
        `/api/comms/requests?box=${canApprove ? "all" : "mine"}`
      )
      setRequests(j.requests)
      if (!canApprove) notifyCommsUnreadChanged()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Talepler yüklenemedi")
      setRequests([])
    }
  }, [canApprove])

  useEffect(() => {
    void load()
  }, [load])

  const focusMissing = Boolean(focusId && requests && !requests.some((r) => r.id === focusId))
  useEffect(() => {
    if (focusMissing) onFocusMissing()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMissing])

  const counts = useMemo(() => {
    const c: Record<string, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 }
    for (const r of requests ?? []) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [requests])

  const list = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR")
    return (requests ?? []).filter((r) => {
      if (status !== "ALL" && r.status !== status) return false
      if (!q) return true
      return [r.subject, r.body, fullName(r.requesterStaff), deptLabel(r.requesterStaff?.department)]
        .join(" ")
        .toLocaleLowerCase("tr-TR")
        .includes(q)
    })
  }, [requests, status, query])

  const pendingInView = list.filter((r) => r.status === "PENDING")
  const selected = (requests ?? []).find((r) => r.id === selectedId) || null

  const afterChange = async () => {
    setChecked(new Set())
    await load()
    notifyCommsUnreadChanged()
    onChanged()
  }

  const runBulk = async (note: string) => {
    if (!bulk) return
    try {
      const j = await commsApi<{ updated: number }>("/api/comms/requests/decide-bulk", {
        method: "POST",
        body: { ids: [...checked], decision: bulk, note },
      })
      const skipped = checked.size - j.updated
      notify(
        [
          j.updated ? `${j.updated} talep ${bulk === "approve" ? "onaylandı" : "reddedildi"}.` : "",
          skipped ? `${skipped} talep daha önce yanıtlandığı için değiştirilmedi.` : "",
        ]
          .filter(Boolean)
          .join(" "),
        j.updated ? "success" : "warning"
      )
      setBulk(null)
      await afterChange()
    } catch (e) {
      notify(e instanceof Error ? e.message : "İşlem başarısız")
    }
  }

  const statusTabs: { key: StatusFilter; label: string }[] = canApprove
    ? [
        { key: "PENDING", label: `Bekleyen (${counts.PENDING})` },
        { key: "APPROVED", label: "Onaylanan" },
        { key: "REJECTED", label: "Reddedilen" },
        { key: "ALL", label: "Tümü" },
      ]
    : [
        { key: "ALL", label: "Tümü" },
        { key: "PENDING", label: `Bekleyen (${counts.PENDING})` },
        { key: "APPROVED", label: "Onaylanan" },
        { key: "REJECTED", label: "Reddedilen" },
        { key: "CANCELLED", label: "Geri çekilen" },
      ]

  if (!requests) return <Spinner />

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 border-b bg-slate-50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {statusTabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setStatus(t.key)
                  setChecked(new Set())
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  status === t.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={canApprove ? "Talep eden, birim veya konu…" : "Konu ara…"}
              className="h-9 w-56 bg-white text-sm"
            />
            {canCreate ? (
              <Button size="sm" onClick={() => setComposeOpen(true)}>
                <Plus className="mr-1 h-4 w-4" /> Yeni talep
              </Button>
            ) : null}
          </div>
        </div>
        {canApprove && canManageLeavesClient() ? (
          <p className="text-xs text-slate-500">
            Personelin “İzinlerim” ekranından gönderdiği izin talepleri burada değil,{" "}
            <Link href="/personel/izinler" className="font-semibold text-blue-700 underline">
              İzin Yönetimi
            </Link>{" "}
            sayfasındadır.
          </p>
        ) : null}
        {canApprove && checked.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm">
            <span className="font-semibold text-blue-900">{checked.size} talep seçildi</span>
            <Button size="sm" onClick={() => setBulk("approve")}>
              <Check className="mr-1 h-4 w-4" /> Toplu onayla
            </Button>
            <Button size="sm" variant="outline" onClick={() => setBulk("reject")}>
              <X className="mr-1 h-4 w-4" /> Toplu reddet
            </Button>
            <button type="button" className="text-xs text-blue-700 underline" onClick={() => setChecked(new Set())}>
              Seçimi temizle
            </button>
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.length === 0 ? (
          <EmptyState
            title={canApprove && status === "PENDING" ? "Bekleyen talep yok 🎉" : "Talep yok"}
            hint={
              canCreate
                ? toFounder
                  ? "Taleplerinizi buradan kurucuya iletebilirsiniz."
                  : "İzin, malzeme, görev değişikliği gibi taleplerinizi buradan yönetime iletebilirsiniz."
                : undefined
            }
            action={canCreate ? <Button size="sm" onClick={() => setComposeOpen(true)}>Talep oluştur</Button> : undefined}
          />
        ) : (
          <ul className="divide-y">
            {canApprove && pendingInView.length > 1 ? (
              <li className="flex items-center gap-3 bg-white px-4 py-2 text-xs text-slate-500">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={pendingInView.every((r) => checked.has(r.id))}
                  onChange={(e) =>
                    setChecked(e.target.checked ? new Set(pendingInView.map((r) => r.id)) : new Set())
                  }
                />
                Bekleyenlerin tümünü seç
              </li>
            ) : null}
            {list.map((r) => (
              <li key={r.id} className={`flex items-start gap-3 px-4 py-3 ${r.newDecision ? "bg-blue-50/60" : "bg-white"}`}>
                {canApprove ? (
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    disabled={r.status !== "PENDING"}
                    checked={checked.has(r.id)}
                    onChange={(e) =>
                      setChecked((prev) => {
                        const next = new Set(prev)
                        if (e.target.checked) next.add(r.id)
                        else next.delete(r.id)
                        return next
                      })
                    }
                  />
                ) : null}
                <button type="button" onClick={() => setSelectedId(r.id)} className="min-w-0 flex-1 text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-slate-900">{r.subject}</p>
                    <Pill className={REQUEST_STATUS_BADGE[r.status]}>{REQUEST_STATUS_LABEL[r.status]}</Pill>
                    {r.newDecision ? <Pill className="bg-blue-600 text-white ring-blue-600">Yeni karar</Pill> : null}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {canApprove
                      ? `${fullName(r.requesterStaff)} · ${deptLabel(r.requesterStaff?.department)} · `
                      : ""}
                    {shortTime(r.createdAt)}
                    {r.attachments?.length ? ` · ${r.attachments.length} ek` : ""}
                    {r.decidedByStaff && r.status !== "PENDING" ? ` · Karar: ${fullName(r.decidedByStaff)}` : ""}
                  </p>
                  <p className="mt-1 line-clamp-1 text-xs text-slate-600">{r.body}</p>
                </button>
                {canApprove && r.status === "PENDING" ? (
                  <QuickDecide id={r.id} onDone={afterChange} />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <RequestDetail
        request={selected}
        canApprove={canApprove}
        canDelete={canApprove}
        onClose={() => setSelectedId(null)}
        onChanged={afterChange}
      />
      <NewRequestDialog toFounder={toFounder} open={composeOpen} onClose={() => setComposeOpen(false)} onCreated={afterChange} />
      <ConfirmDialog
        open={bulk !== null}
        title={bulk === "approve" ? `${checked.size} talep onaylansın mı?` : `${checked.size} talep reddedilsin mi?`}
        description="Talep sahiplerine karar bildirimi gönderilir."
        confirmLabel={bulk === "approve" ? "Onayla" : "Reddet"}
        destructive={bulk === "reject"}
        noteLabel={bulk === "reject" ? "Red gerekçesi" : "Not (isteğe bağlı)"}
        noteRequired={bulk === "reject"}
        onCancel={() => setBulk(null)}
        onConfirm={runBulk}
      />
    </div>
  )
}

type Decision = "approve" | "reject"

/** Talep bu arada yanıtlandıysa mesajı döner; hâlâ bekliyorsa null */
async function checkAnswered(id: string) {
  const j = await commsApi<{ answered: string | null }>(`/api/comms/requests/${id}`)
  return j.answered
}

function DecideConfirm({
  decision,
  onCancel,
  onConfirm,
}: {
  decision: Decision | null
  onCancel: () => void
  onConfirm: (decision: Decision) => Promise<void>
}) {
  return (
    <ConfirmDialog
      open={decision !== null}
      title={decision === "reject" ? "Talebi reddet" : "Talebi onayla"}
      description={`Bu talebi ${decision === "reject" ? "reddetmek" : "onaylamak"} üzeresiniz. Emin misiniz?`}
      confirmLabel="Evet"
      cancelLabel="Hayır"
      destructive={decision === "reject"}
      onCancel={onCancel}
      onConfirm={() => (decision ? onConfirm(decision) : undefined)}
    />
  )
}

function QuickDecide({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState<Decision | null>(null)

  const ask = async () => {
    setBusy(true)
    try {
      const answered = await checkAnswered(id)
      if (answered) {
        notify(answered, "warning")
        await onDone()
      } else setAsking("approve")
    } catch (e) {
      notify(e instanceof Error ? e.message : "İşlem başarısız", "error")
      await onDone()
    } finally {
      setBusy(false)
    }
  }

  const approve = async () => {
    try {
      await commsApi(`/api/comms/requests/${id}/decide`, { method: "POST", body: { decision: "approve" } })
      notify("Talep onaylandı")
    } catch (e) {
      notify(e instanceof Error ? e.message : "İşlem başarısız", "error")
    }
    setAsking(null)
    await onDone()
  }

  return (
    <div className="flex shrink-0 gap-1">
      <button
        type="button"
        title="Hızlı onayla"
        disabled={busy}
        onClick={() => void ask()}
        className="rounded-full bg-emerald-50 p-2 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
      </button>
      <DecideConfirm decision={asking} onCancel={() => setAsking(null)} onConfirm={approve} />
    </div>
  )
}

function Timeline({ r }: { r: StaffCommsRequest }) {
  const steps: { label: string; at?: string | null; done: boolean; tone?: string }[] = [
    { label: "Oluşturuldu", at: r.createdAt, done: true },
    { label: "Yönetim inceledi", at: r.viewedAt, done: Boolean(r.viewedAt) || r.status !== "PENDING" },
    {
      label:
        r.status === "PENDING"
          ? "Karar bekleniyor"
          : r.status === "CANCELLED"
            ? "Geri çekildi"
            : `${REQUEST_STATUS_LABEL[r.status]}${r.decidedByStaff ? ` · ${fullName(r.decidedByStaff)}` : ""}`,
      at: r.decidedAt,
      done: r.status !== "PENDING",
      tone: r.status === "APPROVED" ? "bg-emerald-600" : r.status === "REJECTED" ? "bg-red-600" : undefined,
    },
  ]
  return (
    <ol className="space-y-2">
      {steps.map((s) => (
        <li key={s.label} className="flex items-center gap-3 text-sm">
          <span className={`h-2.5 w-2.5 rounded-full ${s.done ? s.tone || "bg-blue-600" : "bg-slate-300"}`} />
          <span className={s.done ? "text-slate-900" : "text-slate-400"}>{s.label}</span>
          {s.at ? <span className="text-xs text-slate-400">{formatCommsDate(s.at)}</span> : null}
        </li>
      ))}
    </ol>
  )
}

function RequestDetail({
  request,
  canApprove,
  canDelete,
  onClose,
  onChanged,
}: {
  request: StaffCommsRequest | null
  canApprove: boolean
  canDelete: boolean
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState<Decision | "cancel" | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [asking, setAsking] = useState<Decision | null>(null)

  useEffect(() => {
    setNote("")
    if (request && canApprove && request.status === "PENDING" && !request.viewedAt) {
      void commsApi(`/api/comms/requests/${request.id}/view`, { method: "POST" }).catch(() => undefined)
    }
  }, [request, canApprove])

  if (!request) return null

  /** Düğmeye basınca: önce sunucuya sor, sonra emin misiniz penceresi */
  const ask = async (decision: Decision) => {
    setBusy(decision)
    try {
      const answered = await checkAnswered(request.id)
      if (answered) {
        // Pencere açık kalır; yenilenen listeyle birlikte verilen karar görünür
        notify(answered, "warning")
        await onChanged()
      } else if (decision === "reject" && !note.trim()) {
        notify("Reddetmek için kısa bir gerekçe yazın", "warning")
      } else {
        setAsking(decision)
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "İşlem başarısız", "error")
    } finally {
      setBusy(null)
    }
  }

  const decide = async (decision: Decision) => {
    try {
      await commsApi(`/api/comms/requests/${request.id}/decide`, {
        method: "POST",
        body: { decision, note: note.trim() || undefined },
      })
      notify(decision === "approve" ? "Talep onaylandı" : "Talep reddedildi")
      setAsking(null)
      onClose()
      await onChanged()
    } catch (e) {
      notify(e instanceof Error ? e.message : "İşlem başarısız", "error")
      setAsking(null)
      // Bağlantı hatasında yazılan not kaybolmasın; yanıtlanmışsa güncel hali gelsin
      if (await checkAnswered(request.id).catch(() => null)) await onChanged()
    }
  }

  const cancel = async () => {
    setBusy("cancel")
    try {
      await commsApi(`/api/comms/requests/${request.id}/cancel`, { method: "POST" })
      notify("Talep geri çekildi", "success")
      onClose()
    } catch (e) {
      // Bu arada yanıtlanmış olabilir: liste yenilenir, verilen karar görünür
      notify(e instanceof Error ? e.message : "İşlem başarısız", "error")
    } finally {
      setBusy(null)
      setConfirmCancel(false)
    }
    await onChanged()
  }

  const remove = async () => {
    try {
      await commsApi(`/api/comms/requests/${request.id}`, { method: "DELETE" })
      notify("Talep silindi")
      setConfirmDelete(false)
      onClose()
      await onChanged()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Silinemedi")
    }
  }

  const note2 = request.decisionNote || request.rejectReason

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <DialogTitle className="text-left">{request.subject}</DialogTitle>
            <Pill className={REQUEST_STATUS_BADGE[request.status]}>{REQUEST_STATUS_LABEL[request.status as RequestStatus]}</Pill>
          </div>
          <DialogDescription className="text-left">
            {fullName(request.requesterStaff)}
            {request.requesterStaff?.department ? ` · ${deptLabel(request.requesterStaff.department)}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 space-y-4">
          <div className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-900">
            {request.body}
          </div>
          <AttachmentList files={request.attachments} />
          <Timeline r={request} />
          {note2 ? (
            <div
              className={`rounded-lg px-3 py-2 text-sm ${
                request.status === "REJECTED" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"
              }`}
            >
              <span className="font-semibold">Yönetim notu:</span> {note2}
            </div>
          ) : null}

          {canApprove && request.status === "PENDING" ? (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <label className="block text-sm font-medium text-slate-700">
                Karar notu <span className="font-normal text-slate-400">(redde zorunlu)</span>
              </label>
              <textarea
                className="min-h-[4.5rem] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Örn: Uygundur, ilgili birime iletildi."
              />
              <div className="flex gap-3">
                <Button variant="outline" className="min-w-32 flex-1 border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800" disabled={busy !== null} onClick={() => void ask("reject")}>
                  {busy === "reject" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <X className="mr-1 h-4 w-4" />}
                  Reddet
                </Button>
                <Button className="min-w-32 flex-1 bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy !== null} onClick={() => void ask("approve")}>
                  {busy === "approve" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-1 h-4 w-4" />}
                  Onayla
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-between gap-2">
            {!canApprove && request.status === "PENDING" ? (
              <Button variant="outline" disabled={busy !== null} onClick={() => setConfirmCancel(true)}>
                <Undo2 className="mr-1 h-4 w-4" /> Talebi geri çek
              </Button>
            ) : (
              <span />
            )}
            {canDelete ? (
              <Button variant="ghost" className="text-red-700" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="mr-1 h-4 w-4" /> Sil
              </Button>
            ) : null}
          </div>
        </div>
        <DecideConfirm decision={asking} onCancel={() => setAsking(null)} onConfirm={decide} />
        <ConfirmDialog
          open={confirmCancel}
          title="Talebi geri çek"
          description="Bu talebi geri çekmek üzeresiniz. Emin misiniz?"
          confirmLabel="Evet"
          cancelLabel="Hayır"
          destructive
          onCancel={() => setConfirmCancel(false)}
          onConfirm={cancel}
        />
        <ConfirmDialog
          open={confirmDelete}
          title="Talep kalıcı olarak silinsin mi?"
          description="Bu işlem geri alınamaz."
          confirmLabel="Sil"
          destructive
          onCancel={() => setConfirmDelete(false)}
          onConfirm={remove}
        />
      </DialogContent>
    </Dialog>
  )
}

function NewRequestDialog({
  toFounder,
  open,
  onClose,
  onCreated,
}: {
  toFounder: boolean
  open: boolean
  onClose: () => void
  onCreated: () => Promise<void>
}) {
  const [templates, setTemplates] = useState<CommsTemplate[]>([])
  const [templateId, setTemplateId] = useState("")
  const [subject, setSubject] = useState("")
  const [body, setBody] = useState("")
  const [fields, setFields] = useState<FillValues>({})
  const [files, setFiles] = useState<CommsFile[]>([])
  const [uploading, setUploading] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const analysis = analyzeTemplate("request", subject, body)
  const blocked = analysis.unknown.length > 0 || missingFills(analysis.fills, fields).length > 0
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    void commsApi<{ templates: CommsTemplate[] }>("/api/comms/templates?kind=PERSONEL_TALEP")
      .then((j) => setTemplates(j.templates))
      .catch(() => setTemplates([]))
  }, [open])

  const submit = async () => {
    if (!(await askConfirm({ title: "Talep gönderilsin mi?", description: `“${subject.trim()}” talebi ${toFounder ? "kurucuya" : "yönetime"} iletilecek. Emin misiniz?`, confirmLabel: "Evet, gönder" }))) return
    setBusy(true)
    try {
      await commsApi("/api/comms/requests", {
        method: "POST",
        body: { templateId: templateId || undefined, subject, body, fields, attachmentIds: files.map((f) => f.id) },
      })
      notify(toFounder ? "Talebiniz kurucuya iletildi" : "Talebiniz yönetime iletildi")
      setTemplateId("")
      setSubject("")
      setBody("")
      setFields({})
      setFiles([])
      onClose()
      await onCreated()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gönderilemedi")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-left">Yeni talep</DialogTitle>
          <DialogDescription className="text-left">
            Talebiniz {toFounder ? "Kurucu’ya" : "Kurucu ve Müdür’e"} bildirim olarak gider; karar verildiğinde size haber verilir.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-3 space-y-3">
          {templates.length ? (
            <div className="flex flex-wrap gap-2">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTemplateId(t.id)
                    setSubject(t.title)
                    setBody(t.body)
                  }}
                  className={`rounded-full px-3 py-1.5 text-sm ${
                    templateId === t.id ? "bg-blue-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {t.title}
                </button>
              ))}
            </div>
          ) : null}
          <Input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder="Konu" />
          <textarea
            ref={bodyRef}
            className="min-h-[9rem] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            value={body}
            maxLength={10000}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Talebinizi açıklayın…"
          />
          <TemplateWarnings scope="request" texts={[subject, body]} />
          <FillForm labels={analysis.fills} values={fields} onChange={setFields} />
          {analysis.fills.length || analysis.autos.length ? (
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="mb-1 text-xs font-semibold text-slate-500">Önizleme</p>
              <p className="font-semibold"><TemplateText text={subject} scope="request" fills={formatFills(fields)} /></p>
              <div className="whitespace-pre-wrap break-words text-sm leading-6"><TemplateText text={body} scope="request" fills={formatFills(fields)} /></div>
            </div>
          ) : null}
          <AttachmentPicker
            files={files}
            onAdd={(f) => setFiles((l) => [...l, f])}
            onRemove={(id) => setFiles((l) => l.filter((f) => f.id !== id))}
            onBusyChange={setUploading}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Vazgeç
            </Button>
            <Button onClick={() => void submit()} disabled={busy || uploading || blocked || !subject.trim() || !body.trim()}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Talebi gönder
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
