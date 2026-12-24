"use client"

import { askConfirm } from "@/components/comms/ask-confirm"
import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { FinanceTabs } from "../finance-tabs"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Loader2, Pencil } from "lucide-react"

const CHANNEL_TR: Record<string, string> = {
  BANK: "Banka",
  CHECK: "Çek",
  CREDIT_CARD: "Kredi kartı",
  CASH: "Nakit",
  PROMISSORY: "Senet",
  TRANSFER: "Banka",
}

function channelLabel(channel: string) {
  return CHANNEL_TR[channel] ?? channel
}

/** Harcama kanalı + seçilen banka hesabı (ör. "Banka · Akbank - Pos Geliri"). */
function requestChannelText(r: Pick<RequestRow, "channel" | "bankName">) {
  return [channelLabel(r.channel), r.bankName].filter(Boolean).join(" · ")
}

type RequestRow = {
  id: string
  title: string
  expenseItem?: string | null
  requesterName: string
  channel: string
  bankName?: string | null
  status: "PENDING" | "APPROVED" | "COMPLETED" | "REJECTED"
  total: string | number | null
  notes: string | null
  principalApprovedAt: string | null
  founderApprovedAt: string | null
  founderApprovedByName: string | null
  completedAt: string | null
  rejectedByName: string | null
  rejectReason: string | null
  approval?: {
    rule: "dual" | "single"
    summary: string
    partialLabel: string | null
    canApprove: boolean
    canReject: boolean
    canEdit?: boolean
    editResetsApproval?: boolean
  }
}

const money = (n: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(n)

const STATUS_TR: Record<RequestRow["status"], string> = {
  PENDING: "Onay bekliyor",
  APPROVED: "Onaylandı — tutar bekleniyor",
  COMPLETED: "Tamamlandı",
  REJECTED: "Reddedildi",
}

export default function FinansTaleplerPage() {
  const [rows, setRows] = useState<RequestRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState<RequestRow | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const [editNotes, setEditNotes] = useState("")
  const [editError, setEditError] = useState<string | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/api/finans/talepler", { headers: staffAuthHeaders() })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((json as { error?: string }).error || "Yüklenemedi")
      setRows((json as { requests: RequestRow[] }).requests ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hata")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function decide(id: string, action: "approve" | "reject") {
    let reason: string | undefined
    if (action === "reject") {
      const input = window.prompt("Red gerekçesi (opsiyonel):")
      if (input === null) return // İptal: talep reddedilmez
      reason = input.trim() || undefined
    } else if (!(await askConfirm({ title: "Talep onaylansın mı?", description: "Satın alma talebini onaylamak üzeresiniz. Emin misiniz?", tone: "success" }))) return
    setBusyId(id)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch("/api/finans/talepler", {
        method: "POST",
        headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action, id, reason }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((json as { error?: string }).error || "İşlem başarısız")
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hata")
    } finally {
      setBusyId(null)
    }
  }

  function openEdit(row: RequestRow) {
    setEditing(row)
    setEditTitle(row.title)
    setEditNotes(row.notes ?? "")
    setEditError(null)
  }

  async function saveEdit() {
    if (!editing) return
    const title = editTitle.trim()
    const notes = editNotes.trim()
    if (title.length < 3) return setEditError("Harcama kalemi en az 3 karakter olmalı.")
    if (notes.length < 2) return setEditError("Açıklama en az 2 karakter olmalı.")
    setSavingEdit(true)
    setEditError(null)
    try {
      const res = await fetch("/api/finans/talepler", {
        method: "POST",
        headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action: "edit", id: editing.id, title, notes }),
      })
      const json = (await res.json().catch(() => ({}))) as { error?: string; resetApprovals?: boolean }
      if (!res.ok) throw new Error(json.error || "Kaydedilemedi")
      setEditing(null)
      setNotice(
        json.resetApprovals
          ? "Talep güncellendi. İçerik değiştiği için önceki onay sıfırlandı; yeniden onay gerekiyor."
          : "Talep güncellendi.",
      )
      await load()
    } catch (e) {
      setEditError(e instanceof Error ? e.message : "Hata")
    } finally {
      setSavingEdit(false)
    }
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Harcama talepleri</h1>
        <p className="mt-1 text-sm text-slate-500">
          5.000 ₺ üzeri talepler kurucu ve müdür onayı ister; altındakilerde biri yeterlidir. Tutarı
          muhasebe yazılımında muhasebeci girer.
        </p>
      </div>
      <FinanceTabs />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {notice ? <p className="text-sm text-emerald-700">{notice}</p> : null}
      {loading ? (
        <div className="flex items-center gap-2 text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Yükleniyor…
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <Card key={r.id}>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-slate-900">{r.title}</h2>
                    <p className="text-sm text-slate-500">
                      {r.requesterName} · {requestChannelText(r)}
                    </p>
                    {r.notes ? <p className="mt-1 text-sm text-slate-600">{r.notes}</p> : null}
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">
                      {r.total != null && r.total !== "" ? money(Number(r.total)) : "Tutar yok"}
                    </p>
                    <Badge variant="outline">{STATUS_TR[r.status] ?? r.status}</Badge>
                    {r.approval?.partialLabel ? (
                      <Badge className="ml-1 border-violet-200 bg-violet-50 text-violet-800" variant="outline">
                        {r.approval.partialLabel}
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                  <span>{r.approval?.summary ?? "—"}</span>
                  <span>
                    Muhasebe:{" "}
                    {r.completedAt
                      ? "tamamladı"
                      : r.status === "APPROVED"
                        ? "tutar bekleniyor"
                        : "—"}
                  </span>
                  {r.status === "REJECTED" ? (
                    <span>
                      Red:{" "}
                      {[r.rejectedByName, r.rejectReason].filter(Boolean).join(" — ") || "reddedildi"}
                    </span>
                  ) : null}
                </div>
                {r.approval?.canApprove || r.approval?.canReject || r.approval?.canEdit ? (
                  <div className="flex flex-wrap gap-2">
                    {r.approval.canEdit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === r.id}
                        onClick={() => openEdit(r)}
                      >
                        <Pencil className="mr-1 h-3.5 w-3.5" /> Düzenle
                      </Button>
                    ) : null}
                    {r.approval.canApprove ? (
                      <Button
                        size="sm"
                        disabled={busyId === r.id}
                        onClick={() => void decide(r.id, "approve")}
                      >
                        Onayla
                      </Button>
                    ) : null}
                    {r.approval.canReject ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busyId === r.id}
                        onClick={() => void decide(r.id, "reject")}
                      >
                        Reddet
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
          {rows.length === 0 ? <p className="text-sm text-slate-500">Kayıt yok.</p> : null}
        </div>
      )}
      <Dialog open={editing != null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent closeOnEscape>
          <DialogHeader>
            <DialogTitle>Talebi düzenle</DialogTitle>
            <DialogDescription>
              Harcama kalemi veya açıklamadaki hatayı onaydan önce düzeltin. Değişiklik muhasebeye de yansır.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="talep-baslik">Harcama kalemi</Label>
              <Input
                id="talep-baslik"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                maxLength={200}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="talep-aciklama">Açıklama</Label>
              <Textarea
                id="talep-aciklama"
                rows={5}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                maxLength={2000}
              />
            </div>
            {editing?.approval?.editResetsApproval ? (
              <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">
                Bu talep bir kez onaylanmış. İçeriği değiştirirseniz verilen onay sıfırlanır ve
                yeniden onaylanması gerekir.
              </p>
            ) : null}
            {editError ? <p className="text-sm text-red-600">{editError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={savingEdit}>
              İptal
            </Button>
            <Button onClick={() => void saveEdit()} disabled={savingEdit}>
              {savingEdit ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
