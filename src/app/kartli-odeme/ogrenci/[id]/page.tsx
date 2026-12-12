"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowLeft, CreditCard, Printer, Snowflake, Undo2, Users, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { notify } from "@/lib/notify"
import { parseAmountInput } from "@/lib/wallet/money"
import {
  api,
  CHANNEL_TR,
  ENTRY_TR,
  errorMessage,
  Field,
  formatDate,
  formatDateTime,
  formatTL,
  inputClass,
  newKey,
  StatusPill,
  TOPUP_STATUS_TR,
  topUpTone,
  todayKey,
  WALLET_STATUS_TR,
  WalletShell,
  type SalePointDto,
  type WalletOverview,
} from "../../shared"

type Detail = {
  student: { id: string; firstName: string; lastName: string; tcNumber: string; className: string; leftAt: string | null }
  wallet: { id: string; balanceKurus: number; status: string; paymentCode: string; closedAt: string | null } | null
  cards: {
    id: string
    uid: string
    status: string
    assignedAt: string
    assignedBy: string | null
    blockedAt: string | null
    blockedBy: string | null
    blockReason: string | null
  }[]
  salePoints: SalePointDto[]
  limits: { salePointId: string | null; dailyKurus: number; setBy: string | null; updatedAt: string }[]
  today: { spentTotalKurus: number; spentBySalePoint: Record<string, number> }
  entries: {
    id: string
    type: string
    amountKurus: number
    balanceAfterKurus: number
    channel: string | null
    salePoint: string | null
    receiptNo: number | null
    topUpId: string | null
    items: string | null
    actorName: string | null
    note: string | null
    createdAt: string
  }[]
  topUps: {
    id: string
    channel: string
    amountKurus: number
    status: string
    receiptNo: number
    documentNo: string | null
    note: string | null
    staffId: string | null
    staffName: string | null
    approvedBy: string | null
    voidedBy: string | null
    voidReason: string | null
    createdAt: string
  }[]
  siblings: { id: string; name: string; balanceKurus: number; walletStatus: string | null }[]
}

type DialogKind = "topup" | "card" | "transfer" | "adjust" | "refund" | null

export default function StudentWalletPage() {
  const { id } = useParams<{ id: string }>()
  return (
    <WalletShell title="Öğrenci cüzdanı">
      {(ctx) => <StudentWallet studentId={id} overview={ctx.overview} can={ctx.can} />}
    </WalletShell>
  )
}

function StudentWallet({ studentId, overview, can }: { studentId: string; overview: WalletOverview; can: (k: string) => boolean }) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogKind>(null)
  const [reasonAction, setReasonAction] = useState<{ title: string; run: (reason: string) => Promise<void> } | null>(null)

  const load = useCallback(async () => {
    try {
      setDetail(await api<Detail>(`/api/wallet/students/${studentId}`))
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [studentId])

  useEffect(() => {
    void load()
  }, [load])

  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!detail) return <p className="text-sm text-slate-500">Yükleniyor…</p>

  const { student, wallet } = detail
  const closed = wallet?.status === "CLOSED"
  const frozen = wallet?.status === "FROZEN"
  const left = !!student.leftAt
  const balance = wallet?.balanceKurus ?? 0
  const activeCards = detail.cards.filter((c) => c.status === "ACTIVE")

  const toggleFreeze = async () => {
    try {
      await api(`/api/wallet/students/${studentId}/status`, { method: "PATCH", body: { frozen: !frozen } })
      notify(frozen ? "Cüzdan yeniden açıldı." : "Cüzdan donduruldu; kart kasada çalışmaz.", "success")
      await load()
    } catch (e) {
      notify(errorMessage(e), "error")
    }
  }

  return (
    <div className="space-y-5">
      <Link href="/kartli-odeme" className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Öğrenci listesi
      </Link>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">
                {student.firstName} {student.lastName}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {student.className} · TC {student.tcNumber}
                {wallet ? (
                  <>
                    {" "}
                    · Ödeme kodu <span className="font-mono font-medium text-slate-700">{wallet.paymentCode}</span>
                  </>
                ) : null}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {left ? <StatusPill tone="slate">Okuldan ayrıldı · {formatDate(student.leftAt)}</StatusPill> : null}
                {wallet ? (
                  <StatusPill tone={wallet.status === "ACTIVE" ? "green" : wallet.status === "FROZEN" ? "amber" : "slate"}>
                    Cüzdan: {WALLET_STATUS_TR[wallet.status]}
                  </StatusPill>
                ) : (
                  <StatusPill tone="slate">Henüz cüzdan yok (ilk yüklemede açılır)</StatusPill>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Bakiye</div>
              <div className={`text-3xl font-bold tabular-nums ${balance < 0 ? "text-red-600" : "text-slate-900"}`}>{formatTL(balance)}</div>
              <div className="mt-1 text-xs text-slate-500">Bugün harcanan: {formatTL(detail.today.spentTotalKurus)}</div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {can("wallet.create") && !closed && !left ? (
              <Button size="sm" onClick={() => setDialog("topup")} disabled={frozen}>
                <Wallet className="mr-1.5 h-4 w-4" /> Bakiye yükle
              </Button>
            ) : null}
            {can("wallet.edit") && !closed && !left ? (
              <Button size="sm" variant="outline" onClick={() => setDialog("card")}>
                <CreditCard className="mr-1.5 h-4 w-4" /> Kart tanımla
              </Button>
            ) : null}
            {can("wallet.edit") && !closed && detail.siblings.length > 0 && balance > 0 ? (
              <Button size="sm" variant="outline" onClick={() => setDialog("transfer")}>
                <Users className="mr-1.5 h-4 w-4" /> Kardeşe aktar
              </Button>
            ) : null}
            {can("wallet.edit") && wallet && !closed ? (
              <Button size="sm" variant="outline" onClick={toggleFreeze}>
                <Snowflake className="mr-1.5 h-4 w-4" /> {frozen ? "Dondurmayı kaldır" : "Dondur"}
              </Button>
            ) : null}
            {can("wallet.approve") && wallet && !closed ? (
              <Button size="sm" variant="outline" onClick={() => setDialog("adjust")}>
                Düzeltme
              </Button>
            ) : null}
            {can("wallet.approve") && wallet && !closed ? (
              <Button size="sm" variant="outline" onClick={() => setDialog("refund")}>
                <Undo2 className="mr-1.5 h-4 w-4" /> İade et ve kapat
              </Button>
            ) : null}
          </div>
          {left && wallet && !closed && balance > 0 ? (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Öğrenci okuldan ayrıldı ve cüzdanda {formatTL(balance)} kaldı. Veliye iade yapıp “İade et ve kapat” ile kaydedin.
            </p>
          ) : null}
        </div>

        <CardsPanel detail={detail} canEdit={can("wallet.edit")} onChanged={load} askReason={setReasonAction} />
      </div>

      <LimitsPanel detail={detail} salePoints={overview.salePoints} canEdit={can("wallet.edit") && !closed} onChanged={load} />

      <TopUpsPanel
        detail={detail}
        overview={overview}
        canVoid={can("wallet.create")}
        canApprove={can("wallet.approve")}
        onChanged={load}
        askReason={setReasonAction}
      />

      <LedgerPanel entries={detail.entries} />

      {dialog === "topup" ? <TopUpDialog studentId={studentId} overview={overview} canApprove={can("wallet.approve")} onClose={() => setDialog(null)} onDone={load} /> : null}
      {dialog === "card" ? <CardDialog studentId={studentId} hasActive={activeCards.length > 0} onClose={() => setDialog(null)} onDone={load} /> : null}
      {dialog === "transfer" ? <TransferDialog detail={detail} onClose={() => setDialog(null)} onDone={load} /> : null}
      {dialog === "adjust" ? <AdjustDialog studentId={studentId} onClose={() => setDialog(null)} onDone={load} /> : null}
      {dialog === "refund" ? <RefundDialog studentId={studentId} balance={balance} onClose={() => setDialog(null)} onDone={load} /> : null}
      {reasonAction ? <ReasonDialog title={reasonAction.title} run={reasonAction.run} onClose={() => setReasonAction(null)} /> : null}
    </div>
  )
}

// ── Kartlar ─────────────────────────────────────────────────────────────────

function CardsPanel({
  detail,
  canEdit,
  onChanged,
  askReason,
}: {
  detail: Detail
  canEdit: boolean
  onChanged: () => Promise<void>
  askReason: (a: { title: string; run: (reason: string) => Promise<void> }) => void
}) {
  const block = (cardId: string, status: "LOST" | "CANCELLED") =>
    askReason({
      title: status === "LOST" ? "Kart kayıp olarak işaretlensin" : "Kart iptal edilsin",
      run: async (reason) => {
        await api(`/api/wallet/cards/${cardId}`, { method: "PATCH", body: { status, reason } })
        notify("Kart kapatıldı; artık kasada çalışmaz.", "success")
        await onChanged()
      },
    })
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold text-slate-900">Kartlar</h3>
      {detail.cards.length === 0 ? <p className="mt-2 text-sm text-slate-500">Tanımlı kart yok.</p> : null}
      <ul className="mt-3 space-y-3">
        {detail.cards.map((c) => (
          <li key={c.id} className="rounded-lg border border-slate-100 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm">{c.uid}</span>
              <StatusPill tone={c.status === "ACTIVE" ? "green" : "red"}>
                {c.status === "ACTIVE" ? "Aktif" : c.status === "LOST" ? "Kayıp" : "İptal"}
              </StatusPill>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {formatDate(c.assignedAt)} tanımlandı{c.assignedBy ? ` · ${c.assignedBy}` : ""}
              {c.blockedAt ? ` · ${formatDate(c.blockedAt)} kapatıldı${c.blockReason ? ` (${c.blockReason})` : ""}` : ""}
            </p>
            {canEdit && c.status === "ACTIVE" ? (
              <div className="mt-2 flex gap-2">
                <button className="text-xs font-medium text-red-700 hover:underline" onClick={() => block(c.id, "LOST")}>
                  Kayıp
                </button>
                <button className="text-xs font-medium text-slate-600 hover:underline" onClick={() => block(c.id, "CANCELLED")}>
                  İptal
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── Limitler ────────────────────────────────────────────────────────────────

function LimitsPanel({
  detail,
  salePoints,
  canEdit,
  onChanged,
}: {
  detail: Detail
  salePoints: SalePointDto[]
  canEdit: boolean
  onChanged: () => Promise<void>
}) {
  const rows: { salePointId: string | null; label: string; spent: number }[] = [
    { salePointId: null, label: "Toplam (tüm alanlar)", spent: detail.today.spentTotalKurus },
    ...salePoints.map((sp) => ({ salePointId: sp.id, label: sp.name, spent: detail.today.spentBySalePoint[sp.id] ?? 0 })),
  ]
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold text-slate-900">Günlük harcama limitleri</h3>
      <p className="mt-1 text-sm text-slate-500">Boş bırakılan alan limitsizdir. Veli de mobil uygulamadan değiştirebilir.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {rows.map((row) => (
          <LimitRow
            key={row.salePointId ?? "total"}
            studentId={detail.student.id}
            row={row}
            current={detail.limits.find((l) => l.salePointId === row.salePointId) ?? null}
            canEdit={canEdit}
            onChanged={onChanged}
          />
        ))}
      </div>
    </div>
  )
}

function LimitRow({
  studentId,
  row,
  current,
  canEdit,
  onChanged,
}: {
  studentId: string
  row: { salePointId: string | null; label: string; spent: number }
  current: Detail["limits"][number] | null
  canEdit: boolean
  onChanged: () => Promise<void>
}) {
  const initial = current ? (current.dailyKurus / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : ""
  const [value, setValue] = useState(initial)
  const [saving, setSaving] = useState(false)
  useEffect(() => setValue(initial), [initial])
  const dirty = value.trim() !== initial

  const save = async () => {
    const text = value.trim()
    const kurus = text ? parseAmountInput(text) : null
    if (text && kurus === null) {
      notify("Limit tutarı geçersiz.", "error")
      return
    }
    setSaving(true)
    try {
      await api(`/api/wallet/students/${studentId}/limits`, {
        method: "PUT",
        body: { salePointId: row.salePointId, amount: kurus === null ? null : (kurus / 100).toFixed(2) },
      })
      notify(kurus === null ? `${row.label}: limit kaldırıldı.` : `${row.label}: limit kaydedildi.`, "success")
      await onChanged()
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-lg border border-slate-100 p-3">
      <div className="text-sm font-medium text-slate-800">{row.label}</div>
      <div className="mt-2 flex items-center gap-2">
        <input
          className={inputClass}
          inputMode="decimal"
          placeholder="Limitsiz"
          value={value}
          disabled={!canEdit}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && dirty && void save()}
        />
        <span className="text-sm text-slate-500">₺</span>
        {canEdit && dirty ? (
          <Button size="sm" onClick={save} disabled={saving}>
            Kaydet
          </Button>
        ) : null}
      </div>
      <div className="mt-1 text-xs text-slate-500">
        Bugün {formatTL(row.spent)}
        {current ? ` · kalan ${formatTL(Math.max(0, current.dailyKurus - row.spent))}` : ""}
        {current?.setBy ? ` · ${current.setBy}` : ""}
      </div>
    </div>
  )
}

// ── Yüklemeler ──────────────────────────────────────────────────────────────

function TopUpsPanel({
  detail,
  overview,
  canVoid,
  canApprove,
  onChanged,
  askReason,
}: {
  detail: Detail
  overview: WalletOverview
  canVoid: boolean
  canApprove: boolean
  onChanged: () => Promise<void>
  askReason: (a: { title: string; run: (reason: string) => Promise<void> }) => void
}) {
  if (detail.topUps.length === 0) return null
  const today = todayKey()
  const voidable = (t: Detail["topUps"][number]) => {
    if (!canVoid || t.channel === "VPOS") return false
    if (t.status === "AWAITING_APPROVAL") return canApprove || t.staffId === overview.staffId
    if (t.status !== "COMPLETED") return false
    if (canApprove) return true
    const sameDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(t.createdAt)) === today
    return sameDay && t.staffId === overview.staffId
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold text-slate-900">Yüklemeler</h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr>
              <th className="py-2 pr-3 font-medium">Makbuz</th>
              <th className="py-2 pr-3 font-medium">Tarih</th>
              <th className="py-2 pr-3 font-medium">Yöntem</th>
              <th className="py-2 pr-3 font-medium">Belge no</th>
              <th className="py-2 pr-3 font-medium">Yapan</th>
              <th className="py-2 pr-3 font-medium">Durum</th>
              <th className="py-2 pr-3 text-right font-medium">Tutar</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {detail.topUps.map((t) => (
              <tr key={t.id} className="border-t border-slate-100 align-top">
                <td className="py-2 pr-3 font-mono">{t.receiptNo}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(t.createdAt)}</td>
                <td className="py-2 pr-3">{CHANNEL_TR[t.channel] ?? t.channel}</td>
                <td className="py-2 pr-3">{t.documentNo ?? "—"}</td>
                <td className="py-2 pr-3">
                  {t.staffName ?? "Veli"}
                  {t.approvedBy ? <div className="text-xs text-slate-500">Onay: {t.approvedBy}</div> : null}
                </td>
                <td className="py-2 pr-3">
                  <StatusPill tone={topUpTone(t.status)}>{TOPUP_STATUS_TR[t.status] ?? t.status}</StatusPill>
                  {t.voidReason ? <div className="mt-1 text-xs text-slate-500">{t.voidReason}</div> : null}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{formatTL(t.amountKurus)}</td>
                <td className="py-2 text-right whitespace-nowrap">
                  {t.status === "COMPLETED" ? (
                    <a href={`/kartli-odeme/makbuz/${t.id}`} target="_blank" rel="noreferrer" className="mr-3 inline-flex items-center gap-1 text-xs text-blue-700 hover:underline">
                      <Printer className="h-3.5 w-3.5" /> Makbuz
                    </a>
                  ) : null}
                  {voidable(t) ? (
                    <button
                      className="text-xs font-medium text-red-700 hover:underline"
                      onClick={() =>
                        askReason({
                          title: `Makbuz ${t.receiptNo} iptal edilsin`,
                          run: async (reason) => {
                            await api(`/api/wallet/topups/${t.id}/void`, { method: "POST", body: { reason } })
                            notify("Yükleme iptal edildi.", "success")
                            await onChanged()
                          },
                        })
                      }
                    >
                      İptal
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Hesap hareketleri ───────────────────────────────────────────────────────

function LedgerPanel({ entries }: { entries: Detail["entries"] }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold text-slate-900">Hesap hareketleri</h3>
      {entries.length === 0 ? <p className="mt-2 text-sm text-slate-500">Henüz hareket yok.</p> : null}
      {entries.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Tarih</th>
                <th className="py-2 pr-3 font-medium">İşlem</th>
                <th className="py-2 pr-3 font-medium">Açıklama</th>
                <th className="py-2 pr-3 font-medium">Yapan</th>
                <th className="py-2 pr-3 text-right font-medium">Tutar</th>
                <th className="py-2 text-right font-medium">Bakiye</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-t border-slate-100 align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                  <td className="py-2 pr-3">{ENTRY_TR[e.type] ?? e.type}</td>
                  <td className="py-2 pr-3 text-slate-600">
                    {[
                      e.salePoint,
                      e.items,
                      e.channel ? CHANNEL_TR[e.channel] : null,
                      e.receiptNo ? `Makbuz ${e.receiptNo}` : null,
                      e.note,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                  <td className="py-2 pr-3 text-slate-600">{e.actorName ?? ""}</td>
                  <td className={`py-2 pr-3 text-right tabular-nums ${e.amountKurus < 0 ? "text-red-600" : "text-emerald-700"}`}>
                    {e.amountKurus > 0 ? "+" : ""}
                    {formatTL(e.amountKurus)}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatTL(e.balanceAfterKurus)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {entries.length >= 200 ? <p className="mt-2 text-xs text-slate-500">Son 200 hareket gösteriliyor.</p> : null}
        </div>
      ) : null}
    </div>
  )
}

// ── Pencereler ──────────────────────────────────────────────────────────────

function ModalFrame({
  title,
  description,
  onClose,
  children,
  footer,
}: {
  title: string
  description?: string
  onClose: () => void
  children: React.ReactNode
  footer: React.ReactNode
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeOnEscape className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div className="space-y-3 py-2">{children}</div>
        <DialogFooter>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, submit }
}

function TopUpDialog({
  studentId,
  overview,
  canApprove,
  onClose,
  onDone,
}: {
  studentId: string
  overview: WalletOverview
  canApprove: boolean
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const [amount, setAmount] = useState("")
  const [channel, setChannel] = useState("CASH")
  const [documentNo, setDocumentNo] = useState("")
  const [transactionDate, setTransactionDate] = useState(todayKey())
  const [note, setNote] = useState("")
  const key = useRef(newKey())
  const [result, setResult] = useState<{ topUpId: string; receiptNo: number; status: string } | null>(null)
  const kurus = parseAmountInput(amount)
  const needsDoc = channel === "BANK_TRANSFER" || channel === "CARD_TERMINAL"
  const aboveThreshold = kurus !== null && kurus > overview.settings.manualTopUpApprovalThreshold * 100

  const { busy, error, submit } = useSubmit(async () => {
    if (!kurus || kurus <= 0) throw new Error("Tutarı yazın.")
    const r = await api<{ topUpId: string; receiptNo: number; status: string }>(`/api/wallet/students/${studentId}/topups`, {
      method: "POST",
      body: {
        amount: (kurus / 100).toFixed(2),
        channel,
        documentNo,
        transactionDate: needsDoc ? transactionDate : null,
        note,
        idempotencyKey: key.current,
      },
    })
    setResult(r)
    await onDone()
  })

  if (result) {
    return (
      <ModalFrame
        title={result.status === "COMPLETED" ? "Yükleme tamamlandı" : "Yükleme onaya gönderildi"}
        onClose={onClose}
        footer={
          <>
            {result.status === "COMPLETED" ? (
              <a href={`/kartli-odeme/makbuz/${result.topUpId}`} target="_blank" rel="noreferrer">
                <Button variant="outline">
                  <Printer className="mr-1.5 h-4 w-4" /> Makbuz yazdır
                </Button>
              </a>
            ) : null}
            <Button onClick={onClose}>Kapat</Button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          Makbuz no <span className="font-mono font-semibold">{result.receiptNo}</span>.{" "}
          {result.status === "COMPLETED"
            ? "Tutar bakiyeye geçti."
            : "Tutar onay sınırının üstünde; ikinci bir yetkili onaylayınca bakiyeye geçecek."}
        </p>
      </ModalFrame>
    )
  }

  return (
    <ModalFrame
      title="Bakiye yükle"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={busy || !kurus}>
            {kurus ? `${formatTL(kurus)} yükle` : "Yükle"}
          </Button>
        </>
      }
    >
      <Field label="Tutar (₺)">
        <input className={inputClass} inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="ör. 250 veya 1.250,50" />
      </Field>
      <Field label="Ödeme yöntemi">
        <select className={inputClass} value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="CASH">Nakit</option>
          <option value="BANK_TRANSFER">Havale / EFT</option>
          <option value="CARD_TERMINAL">POS cihazı (kredi kartı)</option>
          <option value="OTHER">Diğer</option>
        </select>
      </Field>
      {needsDoc ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={channel === "BANK_TRANSFER" ? "Dekont no" : "Slip no"}>
            <input className={inputClass} value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
          </Field>
          <Field label="İşlem tarihi">
            <input type="date" className={inputClass} value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} />
          </Field>
        </div>
      ) : null}
      <Field label={channel === "OTHER" ? "Açıklama (zorunlu)" : "Açıklama"}>
        <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {aboveThreshold && !canApprove ? (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
          {formatTL(overview.settings.manualTopUpApprovalThreshold * 100)} üstü yükleme ikinci bir yetkilinin onayına düşer.
        </p>
      ) : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </ModalFrame>
  )
}

function CardDialog({
  studentId,
  hasActive,
  onClose,
  onDone,
}: {
  studentId: string
  hasActive: boolean
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const [uid, setUid] = useState("")
  const { busy, error, submit } = useSubmit(async () => {
    if (!uid.trim()) throw new Error("Kartı okutun veya numarasını yazın.")
    await api(`/api/wallet/students/${studentId}/cards`, { method: "POST", body: { uid } })
    notify("Kart tanımlandı.", "success")
    await onDone()
    onClose()
  })
  return (
    <ModalFrame
      title="Kart tanımla"
      description="İmleç kutudayken kartı okuyucuya okutun; numara kendiliğinden yazılır."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={busy || !uid.trim()}>
            Tanımla
          </Button>
        </>
      }
    >
      <Field label="Kart numarası">
        <input
          className={`${inputClass} font-mono`}
          autoFocus
          value={uid}
          onChange={(e) => setUid(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              void submit()
            }
          }}
        />
      </Field>
      {hasActive ? (
        <p className="text-sm text-slate-600">Öğrencinin aktif kartı var; yeni kart ikinci kart olarak eklenir. Eski kart kaybolduysa önce “Kayıp” işaretleyin.</p>
      ) : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </ModalFrame>
  )
}

function TransferDialog({ detail, onClose, onDone }: { detail: Detail; onClose: () => void; onDone: () => Promise<void> }) {
  const [to, setTo] = useState(detail.siblings[0]?.id ?? "")
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const key = useRef(newKey())
  const kurus = parseAmountInput(amount)
  const { busy, error, submit } = useSubmit(async () => {
    if (!kurus) throw new Error("Tutarı yazın.")
    await api(`/api/wallet/students/${detail.student.id}/transfer`, {
      method: "POST",
      body: { toStudentId: to, amount: (kurus / 100).toFixed(2), note, idempotencyKey: key.current },
    })
    notify("Aktarım yapıldı.", "success")
    await onDone()
    onClose()
  })
  return (
    <ModalFrame
      title="Kardeşe aktar"
      description={`Mevcut bakiye ${formatTL(detail.wallet?.balanceKurus ?? 0)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={busy || !kurus || !to}>
            Aktar
          </Button>
        </>
      }
    >
      <Field label="Alacak kardeş">
        <select className={inputClass} value={to} onChange={(e) => setTo(e.target.value)}>
          {detail.siblings.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({formatTL(s.balanceKurus)})
            </option>
          ))}
        </select>
      </Field>
      <Field label="Tutar (₺)">
        <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="Açıklama">
        <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </ModalFrame>
  )
}

function AdjustDialog({ studentId, onClose, onDone }: { studentId: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [direction, setDirection] = useState<"credit" | "debit">("credit")
  const [amount, setAmount] = useState("")
  const [reason, setReason] = useState("")
  const key = useRef(newKey())
  const kurus = parseAmountInput(amount)
  const { busy, error, submit } = useSubmit(async () => {
    if (!kurus) throw new Error("Tutarı yazın.")
    await api(`/api/wallet/students/${studentId}/adjust`, {
      method: "POST",
      body: { direction, amount: (kurus / 100).toFixed(2), reason, idempotencyKey: key.current },
    })
    notify("Düzeltme kaydedildi.", "success")
    await onDone()
    onClose()
  })
  return (
    <ModalFrame
      title="Bakiye düzeltmesi"
      description="Hatalı kayıtları düzeltmek içindir; gerekçe hareket geçmişinde görünür."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={busy || !kurus || !reason.trim()}>
            Kaydet
          </Button>
        </>
      }
    >
      <div className="flex gap-2">
        {(["credit", "debit"] as const).map((d) => (
          <button
            key={d}
            onClick={() => setDirection(d)}
            className={`flex-1 rounded-lg border px-3 py-2 text-sm ${direction === d ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200"}`}
          >
            {d === "credit" ? "Bakiyeye ekle" : "Bakiyeden düş"}
          </button>
        ))}
      </div>
      <Field label="Tutar (₺)">
        <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="Gerekçe">
        <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </ModalFrame>
  )
}

function RefundDialog({
  studentId,
  balance,
  onClose,
  onDone,
}: {
  studentId: string
  balance: number
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const [note, setNote] = useState("")
  const { busy, error, submit } = useSubmit(async () => {
    await api(`/api/wallet/students/${studentId}/refund`, { method: "POST", body: { note } })
    notify("İade kaydedildi, cüzdan kapatıldı.", "success")
    await onDone()
    onClose()
  })
  return (
    <ModalFrame
      title="İade et ve cüzdanı kapat"
      description={`${formatTL(balance)} veliye iade edilmiş olarak kaydedilir ve cüzdan kapanır. Bu işlem geri alınamaz.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy || !note.trim()}>
            İade et ve kapat
          </Button>
        </>
      }
    >
      <Field label="İade nasıl yapıldı?" hint="ör. Nakit olarak veliye verildi / IBAN TR.. hesabına gönderildi">
        <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </ModalFrame>
  )
}

function ReasonDialog({ title, run, onClose }: { title: string; run: (reason: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState("")
  const { busy, error, submit } = useSubmit(async () => {
    await run(reason)
    onClose()
  })
  return (
    <ModalFrame
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy || !reason.trim()}>
            Onayla
          </Button>
        </>
      }
    >
      <Field label="Gerekçe">
        <input className={inputClass} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </ModalFrame>
  )
}
