"use client"

import { askConfirm } from "@/components/comms/ask-confirm"
import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AlertTriangle, ChevronRight, ClipboardList, Loader2, X } from "lucide-react"
import { PendingTasksCard } from "@/components/dashboard/PendingTasksCard"
import {
  ActiveYearCard,
  Bar,
  CommsPanel,
  GradeTable,
  MoreLink,
  NextYearCard,
  OverviewSkeleton,
  Panel as Box,
  PipelineCard,
  SchoolPanel,
  Section,
  TrendChart,
  pct,
} from "@/components/dashboard/kurucu-overview"
import type { FounderOverview } from "@/lib/founder/types"
import { staffAuthHeaders } from "@/lib/permissions/client"

type Panel = "collected" | "expenses" | "monthly" | "daily" | "pending" | "approved" | null

type ExpenseRequest = {
  id: string
  title: string
  requesterName: string
  channel: string
  status: string
  total: string | number | null
  notes: string | null
  founderApprovedAt: string | null
  founderApprovedByName: string | null
  createdAt?: string | null
  sourceCreatedAt?: string | null
  approval?: { summary: string; approverNames: string; canApprove: boolean; canReject: boolean }
}

type IncomeDetail = {
  id: string
  category: string
  title: string
  occurredAt: string
  amount: number
  channel: string | null
  channelLabel: string
}

type ExpenseRow = {
  id: string
  occurredAt: string
  title: string
  amount: number
  channel: string
}

type LedgerRow = {
  id: string
  side: string
  occurredAt: string
  title: string
  amount: number
  channel?: string | null
  channelLabel?: string | null
  tag?: "PLANNED" | "CREDITED" | null
  expenseTitle?: string | null
  payeeIdentityNo?: string | null
  invoiceNo?: string | null
  notes?: string | null
  bankName?: string | null
  checkInstallments?: number | null
  incomeCategory?: string | null
  payerFirstName?: string | null
  payerLastName?: string | null
  payerIdentityNo?: string | null
}

const INCOME_SWATCHES = ["bg-indigo-600", "bg-sky-500", "bg-emerald-600", "bg-amber-500", "bg-violet-500", "bg-rose-500", "bg-slate-500"]

type Finance = {
  tenantName?: string | null
  academicYear?: string | null
  expectedIncome: number
  collectedTotal: number
  collectedNew: number
  collectedRenewal: number
  collectedUnclassified: number
  incomeCategories?: Array<{ name: string; amount: number }>
  incomeDetails?: IncomeDetail[]
  expenseMonth: string
  expenseTotal: number
  expenses: ExpenseRow[]
  selectedMonth: string
  ledgerIncome: number
  ledgerExpense: number
  months: string[]
  rows: LedgerRow[]
  daily: Array<{ date: string; income: number; expense: number }>
}

type Payload = {
  academicYear: { id: string; name: string } | null
  finance: Finance | null
  nextYearFinance: { expectedIncome: number; collectedTotal: number } | null
  trend: Array<{ month: string; income: number; expense: number }>
  financeAvailable: boolean
}

function incomeLines(finance: Finance) {
  if (finance.incomeCategories?.length) return finance.incomeCategories
  const lines = [
    { name: "Yeni kayıt", amount: finance.collectedNew },
    { name: "Kayıt yenileme", amount: finance.collectedRenewal },
  ]
  if (finance.collectedUnclassified > 0) {
    lines.push({ name: "Diğer kayıt", amount: finance.collectedUnclassified })
  }
  return lines
}

const CHANNEL_LABEL: Record<string, string> = {
  BANK: "Banka",
  CHECK: "Çek",
  CREDIT_CARD: "Kredi kartı",
  CASH: "Nakit",
  PROMISSORY: "Senet",
}

function money(value: number) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0,
  }).format(value)
}

function moneyExact(value: number) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function monthUpper(ym: string) {
  const [y, m] = ym.split("-").map(Number)
  if (!y || !m) return ym
  const name = new Date(y, m - 1, 1).toLocaleDateString("tr-TR", { month: "long" })
  return `${name.toLocaleUpperCase("tr-TR")}-${y}`
}

function reportDate(iso: string) {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" })
}

function channelText(row: LedgerRow) {
  if (row.channelLabel) return row.channelLabel
  if (row.channel) return CHANNEL_LABEL[row.channel] ?? row.channel
  return "—"
}

function bookedTotal(rows: LedgerRow[]) {
  return rows.filter((row) => row.tag !== "PLANNED").reduce((sum, row) => sum + row.amount, 0)
}

function parseNoteField(notes: string | null | undefined, label: string): string | null {
  if (!notes) return null
  const match = notes.match(new RegExp(`${label}:\\s*([^·]+)`, "i"))
  return match?.[1]?.trim() || null
}

function leftoverNotes(notes: string | null | undefined): string | null {
  if (!notes?.trim()) return null
  const cleaned = notes
    .replace(/Talep eden:\s*[^·]+/gi, "")
    .replace(/\s*[·]\s*[·]\s*/g, " · ")
    .replace(/^\s*[·]\s*|\s*[·]\s*$/g, "")
    .trim()
  return cleaned || null
}

function StatementDetailFact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value?.trim()) return null
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <dt className="shrink-0 text-xs text-slate-500">{label}</dt>
      <dd className="text-right text-xs font-medium text-slate-900">{value}</dd>
    </div>
  )
}

function statementDetailFacts(row: LedgerRow) {
  const isExpense = row.side === "EXPENSE"
  const requester = parseNoteField(row.notes, "Talep eden")
  const notes = isExpense ? leftoverNotes(row.notes) : row.notes?.trim() || null
  const payer = [row.payerFirstName, row.payerLastName].filter(Boolean).join(" ").trim()

  return (
    <dl className="divide-y divide-slate-100">
      {isExpense ? (
        <>
          <StatementDetailFact label="Harcama türü" value={row.expenseTitle || row.title} />
          <StatementDetailFact label="Ödeme yapılan / tedarikçi" value={row.payeeIdentityNo} />
          <StatementDetailFact label="Talep eden" value={requester} />
          <StatementDetailFact label="Açıklama" value={row.invoiceNo} />
        </>
      ) : (
        <>
          <StatementDetailFact label="Gelir kalemi" value={row.incomeCategory} />
          <StatementDetailFact label="Ödeme yapan" value={payer || null} />
          <StatementDetailFact label="TC kimlik" value={row.payerIdentityNo} />
        </>
      )}
      <StatementDetailFact label="Ödeme kanalı" value={channelText(row)} />
      <StatementDetailFact label="Banka" value={row.bankName} />
      <StatementDetailFact
        label="Çek vade sayısı"
        value={row.checkInstallments != null ? String(row.checkInstallments) : null}
      />
      <StatementDetailFact label="Not" value={notes} />
      <StatementDetailFact label="Tarih" value={reportDate(row.occurredAt)} />
      <StatementDetailFact label="Tutar" value={moneyExact(row.amount)} />
    </dl>
  )
}

function titleCaseTr(value: string) {
  if (!value) return value
  return value.charAt(0).toLocaleUpperCase("tr-TR") + value.slice(1)
}

function monthLabel(ym: string) {
  const [y, m] = ym.split("-").map(Number)
  if (!y || !m) return ym
  return titleCaseTr(
    new Date(y, m - 1, 1).toLocaleDateString("tr-TR", { month: "long", year: "numeric" })
  )
}

function dayLabel(iso: string) {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  return date.toLocaleDateString("tr-TR")
}

export function KurucuFinanceDashboard() {
  const [data, setData] = useState<Payload | null>(null)
  const [month, setMonth] = useState("")
  const [panel, setPanel] = useState<Panel>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState("Panel")
  const [overview, setOverview] = useState<FounderOverview | null>(null)
  const [overviewError, setOverviewError] = useState<string | null>(null)
  const [requests, setRequests] = useState<ExpenseRequest[]>([])
  const [requestsError, setRequestsError] = useState<string | null>(null)
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null)

  const load = useCallback(async (nextMonth?: string) => {
    setLoading(true)
    setError(null)
    try {
      const query = nextMonth ? `?month=${nextMonth}` : ""
      const res = await fetch(`/api/finans/kurucu${query}`, {
        headers: staffAuthHeaders(),
        cache: "no-store",
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json) throw new Error(json?.error || "Finans özeti yüklenemedi")
      setData(json)
      setMonth(json.finance?.selectedMonth || nextMonth || "")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Özet yüklenemedi")
    } finally {
      setLoading(false)
    }
  }, [])

  const loadOverview = useCallback(async () => {
    setOverviewError(null)
    try {
      const res = await fetch("/api/dashboard/kurucu", { headers: staffAuthHeaders(), cache: "no-store" })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((json as { error?: string }).error || "Panel özeti yüklenemedi")
      setOverview(json as FounderOverview)
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : "Panel özeti yüklenemedi")
    }
  }, [])

  const loadRequests = useCallback(async () => {
    setRequestsError(null)
    try {
      await fetch("/api/finans/talepler", {
        method: "POST",
        headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      })
      const res = await fetch("/api/finans/talepler", {
        headers: staffAuthHeaders(),
        cache: "no-store",
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((json as { error?: string }).error || "Talepler yüklenemedi")
      setRequests((json as { requests?: ExpenseRequest[] }).requests ?? [])
    } catch (err) {
      setRequestsError(err instanceof Error ? err.message : "Talepler yüklenemedi")
    }
  }, [])

  useEffect(() => {
    const department = localStorage.getItem("staff_department")
    setTitle(department === "KURUCU" ? "Kurucu paneli" : "Yönetim paneli")
    void load()
    void loadOverview()
    void loadRequests()
  }, [load, loadOverview, loadRequests])

  async function decideRequest(id: string, action: "approve" | "reject", reason?: string) {
    const approve = action === "approve"
    const sure = await askConfirm({
      title: approve ? "Talep onaylansın mı?" : "Talep reddedilsin mi?",
      description: `Satın alma talebini ${approve ? "onaylamak" : "reddetmek"} üzeresiniz. Emin misiniz?`,
      tone: approve ? "success" : "danger",
    })
    if (!sure) return
    setRequestBusyId(id)
    setRequestsError(null)
    try {
      const res = await fetch("/api/finans/talepler", {
        method: "POST",
        headers: { ...staffAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action, id, reason }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((json as { error?: string }).error || "İşlem başarısız")
      await loadRequests()
    } catch (err) {
      setRequestsError(err instanceof Error ? err.message : "İşlem başarısız")
    } finally {
      setRequestBusyId(null)
    }
  }

  function open(next: Exclude<Panel, null>) {
    setPanel((current) => (current === next ? null : next))
  }

  const finance = data?.finance
  const collectedLines = finance ? incomeLines(finance) : []
  const splitTotal = collectedLines.reduce((sum, line) => sum + line.amount, 0)
  const pendingRequests = requests.filter((row) => row.status === "PENDING")
  const approvedRequests = requests.filter(
    (row) => row.status === "APPROVED" || row.status === "COMPLETED"
  )
  const today = titleCaseTr(
    new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })
  )
  const monthIncome = finance ? bookedTotal(finance.rows.filter((row) => row.side === "INCOME")) : 0
  const monthExpense = finance ? bookedTotal(finance.rows.filter((row) => row.side === "EXPENSE")) : 0
  const lists: Array<{ key: Exclude<Panel, null>; label: string; hint: string }> = finance
    ? [
        { key: "monthly", label: "Aylık gelir gider dökümü", hint: monthLabel(finance.selectedMonth) },
        { key: "daily", label: "Günlük gelir gider", hint: `${finance.daily.length} gün hareket` },
        { key: "expenses", label: "Bu ayın giderleri", hint: money(finance.expenseTotal) },
        { key: "collected", label: "Tahsilat listesi", hint: `${finance.incomeDetails?.length ?? 0} tahsilat` },
        { key: "approved", label: "Onaylanmış talepler", hint: `${approvedRequests.length} talep` },
      ]
    : [{ key: "approved", label: "Onaylanmış talepler", hint: `${approvedRequests.length} talep` }]
  const jumps = [
    { id: "kayitlar", label: "Kayıtlar" },
    { id: "finans", label: "Finans" },
    { id: "haberlesme", label: "İç haberleşme" },
    { id: "okul", label: "Okul geneli" },
  ]

  return (
    <div className="min-h-screen w-full px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-[1500px] space-y-8">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{today}</p>
          </div>
          <nav aria-label="Panel bölümleri" className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {jumps.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </header>

        <div className="space-y-3 empty:hidden">
          {error ? <Notice tone="red">{error}</Notice> : null}
          {requestsError ? <Notice tone="red">{requestsError}</Notice> : null}
          {pendingRequests.length > 0 ? (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 sm:px-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                    <ClipboardList className="h-4 w-4 text-amber-700" aria-hidden />
                    {pendingRequests.length} harcama talebi onay bekliyor
                  </p>
                  <ul className="mt-2 space-y-1">
                    {pendingRequests.slice(0, 3).map((row) => {
                      const numeric = row.total == null || row.total === "" ? null : Number(row.total)
                      const amount = numeric != null && Number.isFinite(numeric) ? moneyExact(numeric) : "Tutar yok"
                      return (
                        <li key={row.id} className="truncate text-sm text-amber-900">
                          <span className="font-medium">{row.title || "Ürün / hizmet adı yok"}</span>
                          {" · "}
                          {row.requesterName || "—"} · {amount}
                        </li>
                      )
                    })}
                    {pendingRequests.length > 3 ? (
                      <li className="text-xs font-medium text-amber-800">+{pendingRequests.length - 3} talep daha</li>
                    ) : null}
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => open("pending")}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-amber-700 px-4 text-sm font-semibold text-white hover:bg-amber-800"
                >
                  Talepleri incele
                </button>
              </div>
            </section>
          ) : null}
          <PendingTasksCard exclude="expense" onlyIfPending />
        </div>

        <Section id="kayitlar" title="Kayıtlar" hint="Bu yıl ve gelecek yıl yan yana" action={<MoreLink href="/renewal/istatistik">Kayıt istatistikleri</MoreLink>}>
          {overviewError ? (
            <div className="space-y-3">
              <Notice tone="red">{overviewError}</Notice>
              <button type="button" onClick={() => void loadOverview()} className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700">
                Tekrar dene
              </button>
            </div>
          ) : !overview ? (
            <OverviewSkeleton />
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                {overview.active ? (
                  <ActiveYearCard year={overview.active} finance={finance ?? null} />
                ) : (
                  <Notice tone="amber">Aktif akademik yıl tanımlı değil. Akademik Takvim sayfasından seçebilirsiniz.</Notice>
                )}
                {overview.next ? (
                  <NextYearCard year={overview.next} finance={data?.nextYearFinance ?? null} />
                ) : (
                  <Notice tone="amber">Sonraki akademik yıl tanımlı değil. Akademik Takvim sayfasından ekleyince burada görünür.</Notice>
                )}
              </div>
              {overview.next ? (
                <div className="grid items-start gap-4 lg:grid-cols-3">
                  <div className="min-w-0 lg:col-span-2">
                    <GradeTable rows={overview.grades} activeLabel={overview.active?.label ?? "Bu yıl"} nextLabel={overview.next.label} />
                  </div>
                  <PipelineCard next={overview.next} pipeline={overview.pipeline} />
                </div>
              ) : null}
            </div>
          )}
        </Section>

        <Section id="finans" title="Finans" hint="Tutarlar muhasebeden anlık gelir" action={<MoreLink href="/finans">Finans sayfası</MoreLink>}>
          {data && !data.financeAvailable ? (
            <div className="mb-4">
              <Notice tone="amber">Muhasebe özeti şu an alınamadı; tutarlar gösterilemiyor. Kayıt sayıları bundan etkilenmez.</Notice>
            </div>
          ) : null}
          {finance && finance.collectedUnclassified > 0 && !finance.incomeCategories ? (
            <div className="mb-4">
              <Notice tone="amber">
                {money(finance.collectedUnclassified)} tahsilat yeni kayıt veya yenileme olarak işaretli değil. Toplam tahsilata dahil, iki satıra
                dağıtılmadı.
              </Notice>
            </div>
          ) : null}
          {loading && !data ? (
            <OverviewSkeleton />
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-3">
              {finance ? (
                <Box className="lg:col-span-2">
                  <dl className="grid grid-cols-1 gap-4 border-b border-slate-100 pb-5 sm:grid-cols-3">
                    <MoneyFact label={`${monthLabel(finance.selectedMonth)} geliri`} value={monthIncome} tone="text-emerald-700" />
                    <MoneyFact label={`${monthLabel(finance.selectedMonth)} gideri`} value={monthExpense} tone="text-rose-700" />
                    <MoneyFact label="Kalan (gelir − gider)" value={monthIncome - monthExpense} tone="text-slate-900" />
                  </dl>
                  {data?.trend?.length ? (
                    <div className="pt-5">
                      <TrendChart series={data.trend} />
                    </div>
                  ) : null}
                </Box>
              ) : null}
              <div className="space-y-4">
                {finance ? (
                  <Box>
                    <h3 className="text-sm font-semibold text-slate-900">Tahsilat dağılımı</h3>
                    <p className="text-xs text-slate-500">{finance.academicYear || data?.academicYear?.name}</p>
                    <ul className="mt-3 space-y-3">
                      {collectedLines.map((line) => (
                        <li key={line.name}>
                          <div className="mb-1 flex justify-between gap-3 text-sm">
                            <span className="text-slate-600">{line.name}</span>
                            <span className="font-semibold tabular-nums text-slate-900">{money(line.amount)}</span>
                          </div>
                          <Bar value={pct(line.amount, splitTotal)} color="bg-emerald-600" />
                        </li>
                      ))}
                    </ul>
                  </Box>
                ) : null}
                <Box className="!p-2">
                  <ul className="divide-y divide-slate-100">
                    {lists.map((item) => (
                      <li key={item.key}>
                        <button
                          type="button"
                          onClick={() => open(item.key)}
                          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50"
                        >
                          <span className="text-sm font-medium text-slate-800">{item.label}</span>
                          <span className="flex items-center gap-1 whitespace-nowrap text-sm tabular-nums text-slate-500">
                            {item.hint}
                            <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Box>
              </div>
            </div>
          )}
        </Section>

        {overview ? (
          <>
            <Section id="haberlesme" title="İç haberleşme" action={<MoreLink href="/mesajlar">İç haberleşmeyi aç</MoreLink>}>
              <CommsPanel comms={overview.comms} />
            </Section>
            <Section id="okul" title="Okul geneli">
              <SchoolPanel school={overview.school} />
            </Section>
          </>
        ) : null}

        {panel ? (
          <DashboardModal onClose={() => setPanel(null)}>
            {panel === "pending" || panel === "approved" ? (
              <RequestPanel
                mode={panel}
                rows={panel === "pending" ? pendingRequests : approvedRequests}
                error={requestsError}
                busyId={requestBusyId}
                onClose={() => setPanel(null)}
                onDecide={(id, action, reason) => void decideRequest(id, action, reason)}
              />
            ) : finance ? (
              <DetailPanel
                panel={panel}
                finance={finance}
                month={month}
                loading={loading}
                onMonth={(value) => void load(value)}
                onClose={() => setPanel(null)}
              />
            ) : null}
          </DashboardModal>
        ) : null}
      </div>
    </div>
  )
}

function DashboardModal({
  children,
  onClose,
}: {
  children: ReactNode
  onClose: () => void
}) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener("keydown", onKey)
    }
  }, [onClose])

  if (!mounted) return null

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 sm:p-6">
      <button
        type="button"
        className="fixed inset-0 bg-slate-900/45"
        aria-label="Kapat"
        onClick={onClose}
      />
      <div className="relative z-10 my-2 w-full max-w-6xl">{children}</div>
    </div>,
    document.body
  )
}

function RequestPanel({
  mode,
  rows,
  error,
  busyId,
  onClose,
  onDecide,
}: {
  mode: "pending" | "approved"
  rows: ExpenseRequest[]
  error: string | null
  busyId: string | null
  onClose: () => void
  onDecide: (id: string, action: "approve" | "reject", reason?: string) => void
}) {
  const [reasons, setReasons] = useState<Record<string, string>>({})

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {mode === "pending" ? "Bekleyen talepler" : "Onaylanmış talepler"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "pending"
              ? "5.000 ₺ üzeri talepler kurucu ve müdür onayı ister; altındakilerde biri yeterlidir."
              : "Onayı verilmiş talepler ve onaylayan kişi."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          aria-label="Kapat"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="max-h-[75vh] space-y-3 overflow-y-auto p-4 sm:p-5">
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            {mode === "pending" ? "Bekleyen talep yok." : "Onaylanmış talep yok."}
          </p>
        ) : (
          rows.map((row) => {
            const when = row.sourceCreatedAt || row.createdAt
            const numeric = row.total == null || row.total === "" ? null : Number(row.total)
            const amount =
              numeric != null && Number.isFinite(numeric) ? moneyExact(numeric) : "Tutar girilmemiş"
            return (
              <article key={row.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{row.title || "Ürün / hizmet adı yok"}</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {row.status === "COMPLETED"
                        ? "Tamamlandı"
                        : row.status === "APPROVED"
                          ? "Onaylandı — tutar muhasebede girilecek"
                          : row.approval?.summary ?? "Onay bekliyor"}
                    </p>
                  </div>
                  <p className="text-lg font-semibold tabular-nums text-slate-900">{amount}</p>
                </div>
                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Talep eden</dt>
                    <dd className="mt-0.5 text-slate-800">{row.requesterName || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Harcama kanalı</dt>
                    <dd className="mt-0.5 text-slate-800">{CHANNEL_LABEL[row.channel] ?? row.channel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Ürün veya hizmet</dt>
                    <dd className="mt-0.5 text-slate-800">{row.title || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Talep tarihi</dt>
                    <dd className="mt-0.5 text-slate-800">{when ? dayLabel(when) : "—"}</dd>
                  </div>
                  {mode === "approved" ? (
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Onaylayan</dt>
                      <dd className="mt-0.5 text-slate-800">
                        {row.approval?.approverNames || row.founderApprovedByName || "Ad kaydı yok"}
                      </dd>
                    </div>
                  ) : null}
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Açıklama</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-slate-800">
                      {row.notes?.trim() ? row.notes : "Açıklama yok"}
                    </dd>
                  </div>
                </dl>
                {mode === "pending" && (row.approval?.canApprove || row.approval?.canReject) ? (
                  <div className="mt-4 space-y-2">
                    <input
                      value={reasons[row.id] ?? ""}
                      onChange={(event) =>
                        setReasons((current) => ({ ...current, [row.id]: event.target.value }))
                      }
                      placeholder="Red gerekçesi (isteğe bağlı)"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
                    />
                    <div className="flex flex-wrap gap-2">
                      {row.approval?.canApprove ? (
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => onDecide(row.id, "approve")}
                          className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                        >
                          {busyId === row.id ? "İşleniyor…" : "Onayla"}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => onDecide(row.id, "reject", reasons[row.id])}
                        className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        Reddet
                      </button>
                    </div>
                  </div>
                ) : null}
              </article>
            )
          })
        )}
      </div>
    </section>
  )
}

function DetailPanel({
  panel,
  finance,
  month,
  loading,
  onMonth,
  onClose,
}: {
  panel: "collected" | "expenses" | "monthly" | "daily"
  finance: Finance
  month: string
  loading: boolean
  onMonth: (value: string) => void
  onClose: () => void
}) {
  if (panel === "collected") {
    const details = finance.incomeDetails ?? []
    const groups = incomeLines(finance).map((line) => ({
      ...line,
      rows: details.filter((row) => row.category === line.name),
    }))
    return (
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-200/70">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tahsil edilen gelir</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {finance.academicYear || "Aktif akademik yıl"}
              {details.length ? ` · ${details.length} tahsilat` : ""}
            </p>
          </div>
          <CloseButton onClose={onClose} />
        </div>
        <div className="divide-y divide-slate-100">
          {groups.map((group, index) => (
            <div key={group.name} className="px-4 py-4 sm:px-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <span className={`h-2 w-2 rounded-full ${INCOME_SWATCHES[index % INCOME_SWATCHES.length]}`} />
                  {group.name}
                </p>
                <p className="text-sm font-semibold tabular-nums text-slate-900">{moneyExact(group.amount)}</p>
              </div>
              {group.rows.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[36rem] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        <th className="px-2 py-2">Tarih</th>
                        <th className="px-2 py-2">Açıklama</th>
                        <th className="px-2 py-2">Kanal</th>
                        <th className="px-2 py-2 text-right">Tutar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.rows.map((row) => (
                        <tr key={row.id} className="border-b border-slate-50">
                          <td className="whitespace-nowrap px-2 py-2 text-slate-500">{reportDate(row.occurredAt)}</td>
                          <td className="px-2 py-2 text-slate-800">{row.title}</td>
                          <td className="whitespace-nowrap px-2 py-2 text-slate-600">
                            {row.channelLabel || "—"}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-right font-medium tabular-nums text-slate-900">
                            {moneyExact(row.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : group.amount === 0 ? (
                <p className="text-sm text-slate-400">Bu kalemde tahsilat yok.</p>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    )
  }

  if (panel === "monthly") {
    return (
      <div className={loading ? "opacity-70" : ""}>
        <div className="mb-3 flex items-center justify-end gap-2">
          {loading ? (
            <span className="mr-auto inline-flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Güncelleniyor
            </span>
          ) : null}
          <MonthSelect month={month} months={finance.months} onMonth={onMonth} />
          <CloseButton onClose={onClose} />
        </div>
        <MonthlyStatement finance={finance} />
      </div>
    )
  }

  const heading =
    panel === "expenses"
      ? `Giderler · ${monthLabel(finance.expenseMonth)}`
      : `Günlük özet · ${monthLabel(finance.selectedMonth)}`
  const dailyIncome = finance.daily.reduce((sum, row) => sum + row.income, 0)
  const dailyExpense = finance.daily.reduce((sum, row) => sum + row.expense, 0)

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-200/70">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">{heading}</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {panel === "expenses" ? `${finance.expenses.length} kayıt` : "Seçilen ayın gün dökümü"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {panel === "daily" ? (
            <MonthSelect month={month} months={finance.months} onMonth={onMonth} />
          ) : null}
          <CloseButton onClose={onClose} />
        </div>
      </div>

      {panel === "daily" ? (
        <div className="grid grid-cols-1 gap-px border-b border-slate-100 bg-slate-100 sm:grid-cols-3">
          <MiniStat label="Gelir" value={money(dailyIncome)} tone="in" />
          <MiniStat label="Gider" value={money(dailyExpense)} tone="out" />
          <MiniStat
            label="Net"
            value={money(dailyIncome - dailyExpense)}
            tone={dailyIncome - dailyExpense >= 0 ? "in" : "out"}
          />
        </div>
      ) : null}

      <div className={`px-2 py-2 sm:px-3 sm:py-3 ${loading ? "opacity-60" : ""}`}>
        {loading ? (
          <div className="flex items-center gap-2 px-2 py-1 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Güncelleniyor
          </div>
        ) : null}

        {panel === "expenses" ? (
          <Table
            headers={["Tarih", "Açıklama", "Kanal", "Tutar"]}
            align={["left", "left", "left", "right"]}
            empty="Bu ay gider yok."
            rows={finance.expenses.map((row) => ({
              key: row.id,
              cells: [
                dayLabel(row.occurredAt),
                row.title,
                CHANNEL_LABEL[row.channel] ?? row.channel,
                money(row.amount),
              ],
            }))}
          />
        ) : null}

        {panel === "daily" ? (
          <Table
            headers={["Gün", "Gelir", "Gider", "Net"]}
            align={["left", "right", "right", "right"]}
            empty="Bu ay günlük hareket yok."
            rows={finance.daily.map((row) => ({
              key: row.date,
              cells: [
                dayLabel(row.date),
                money(row.income),
                money(row.expense),
                money(row.income - row.expense),
              ],
              tone: row.income - row.expense >= 0 ? "in" : "out",
            }))}
          />
        ) : null}
      </div>
    </section>
  )
}

function MonthSelect({
  month,
  months,
  onMonth,
}: {
  month: string
  months: string[]
  onMonth: (value: string) => void
}) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-600 sm:flex-none">
      <span className="sr-only">Ay</span>
      <select
        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 sm:w-52"
        value={month}
        onChange={(event) => onMonth(event.target.value)}
      >
        {months.map((item) => (
          <option key={item} value={item}>
            {monthLabel(item)}
          </option>
        ))}
      </select>
    </label>
  )
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
      aria-label="Tabloyu kapat"
    >
      <X className="h-5 w-5" />
    </button>
  )
}

function MonthlyStatement({ finance }: { finance: Finance }) {
  const incomeRows = finance.rows.filter((row) => row.side === "INCOME")
  const expenseRows = finance.rows.filter((row) => row.side === "EXPENSE")
  const incomeBooked = bookedTotal(incomeRows)
  const incomePlanned = incomeRows
    .filter((row) => row.tag === "PLANNED")
    .reduce((sum, row) => sum + row.amount, 0)
  const expenseBooked = bookedTotal(expenseRows)
  const net = incomeBooked - expenseBooked

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b-2 border-slate-800 px-4 py-4 text-center">
        {finance.tenantName ? (
          <p className="text-sm font-semibold tracking-wide text-slate-500">{finance.tenantName}</p>
        ) : null}
        <h2 className="mt-1 text-base font-bold uppercase tracking-wide text-slate-900 sm:text-xl">
          {monthUpper(finance.selectedMonth)} tarihli gelir gider ödeme özet tablosu
        </h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2">
        <StatementColumn
          title="Gelirler"
          empty="Bu ay gelir yok."
          totalLabel="Toplam gelir (hesaba geçen)"
          rows={incomeRows}
          total={incomeBooked}
          planned={incomePlanned}
          divider
        />
        <StatementColumn
          title="Giderler"
          empty="Bu ay gider yok."
          totalLabel="Toplam gider"
          rows={expenseRows}
          total={expenseBooked}
        />
      </div>

      <div
        className={`border-t-[3px] border-slate-800 px-4 py-3 text-right text-sm font-semibold ${
          net >= 0 ? "text-emerald-700" : "text-red-700"
        }`}
      >
        Net (hesaba geçen gelir − gider): {moneyExact(net)}
        {incomePlanned > 0 ? (
          <span className="mt-1 block text-xs font-medium text-amber-800">
            + Planlanmış gelir: {moneyExact(incomePlanned)}
          </span>
        ) : null}
      </div>
    </div>
  )
}

function StatementColumn({
  title,
  empty,
  totalLabel,
  rows,
  total,
  planned = 0,
  divider = false,
}: {
  title: string
  empty: string
  totalLabel: string
  rows: LedgerRow[]
  total: number
  planned?: number
  divider?: boolean
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = rows.find((row) => row.id === selectedId) ?? null

  return (
    <section
      className={`border-b-[3px] border-slate-800 lg:border-b-0 ${
        divider ? "lg:border-r-[3px]" : ""
      }`}
    >
      <div className="border-b-2 border-slate-800 bg-white px-4 py-3">
        <h3 className="text-base font-bold uppercase tracking-wide text-slate-900">{title}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse">
          <thead className="bg-slate-100">
            <tr className="border-b-2 border-slate-400">
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-700">
                Açıklama
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-700">
                Kanal
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-700">
                Tutar
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-700">
                Tarih
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const open = selectedId === row.id
              return (
                <Fragment key={row.id}>
                  <tr
                    className={`cursor-pointer border-b border-slate-300 align-top transition ${
                      open ? "bg-indigo-50/70" : "bg-white hover:bg-slate-50"
                    }`}
                    onClick={() => setSelectedId(open ? null : row.id)}
                    aria-expanded={open}
                  >
                    <td className="px-4 py-2.5 text-sm font-medium text-slate-800">
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span className="whitespace-normal break-words">{row.title}</span>
                        {row.tag === "PLANNED" ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Planlanmış
                          </span>
                        ) : null}
                        {row.tag === "CREDITED" ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Hesaba geçti
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm text-slate-600">{channelText(row)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-sm font-medium tabular-nums text-slate-800">
                      {moneyExact(row.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-sm text-slate-500">
                      {reportDate(row.occurredAt)}
                    </td>
                  </tr>
                  {open && selected ? (
                    <tr className="border-b border-indigo-200 bg-indigo-50/40">
                      <td colSpan={4} className="px-4 py-3">
                        <div
                          role="dialog"
                          aria-label={`${row.title} detayı`}
                          className="max-w-md rounded-xl border border-slate-200 bg-white p-3 shadow-sm ring-1 ring-slate-100"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className="mb-2 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                {row.side === "EXPENSE" ? "Gider detayı" : "Gelir detayı"}
                              </p>
                              <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">{row.title}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedId(null)}
                              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              aria-label="Detayı kapat"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                          {statementDetailFacts(selected)}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              )
            })}
            {rows.length === 0 ? (
              <tr>
                <td className="px-4 py-3 text-sm text-slate-400" colSpan={4}>
                  {empty}
                </td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr className="border-t-[3px] border-slate-800 bg-slate-100 font-semibold">
              <td className="px-4 py-3 text-sm text-slate-800" colSpan={2}>
                {totalLabel}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right text-sm tabular-nums text-slate-900">
                {moneyExact(total)}
              </td>
              <td />
            </tr>
            {planned > 0 ? (
              <tr className="bg-amber-50/80 text-sm font-medium text-amber-900">
                <td className="px-4 py-3" colSpan={2}>
                  Planlanmış (henüz hesaba geçmedi)
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{moneyExact(planned)}</td>
                <td />
              </tr>
            ) : null}
          </tfoot>
        </table>
      </div>
    </section>
  )
}

function MoneyFact({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div>
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className={`mt-1 text-2xl font-semibold tabular-nums tracking-tight ${tone}`}>{money(value)}</dd>
    </div>
  )
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone: "in" | "out" }) {
  return (
    <div className="bg-white px-4 py-3 sm:px-5">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p
        className={`mt-1 text-lg font-semibold tabular-nums ${
          tone === "in" ? "text-emerald-700" : "text-rose-700"
        }`}
      >
        {value}
      </p>
    </div>
  )
}

function Notice({ children, tone }: { children: ReactNode; tone: "amber" | "red" }) {
  const styles =
    tone === "red"
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : "border-amber-200 bg-amber-50 text-amber-900"
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${styles}`}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{children}</p>
    </div>
  )
}

function Table({
  headers,
  rows,
  align,
  empty,
}: {
  headers: string[]
  rows: Array<{ key: string; cells: string[]; tone?: "in" | "out" }>
  align: Array<"left" | "right">
  empty: string
}) {
  if (rows.length === 0) {
    return <p className="px-3 py-8 text-center text-sm text-slate-500">{empty}</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] border-separate border-spacing-0 text-left text-sm">
        <thead>
          <tr>
            {headers.map((header, index) => (
              <th
                key={header}
                className={`border-b border-slate-100 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 ${
                  align[index] === "right" ? "text-right" : "text-left"
                }`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="hover:bg-slate-50/80">
              {row.cells.map((cell, index) => {
                const isKind = headers[index] === "Tür"
                const isMoney = align[index] === "right"
                return (
                  <td
                    key={`${row.key}-${index}`}
                    className={`border-b border-slate-50 px-3 py-2.5 text-slate-800 ${
                      isMoney ? "text-right font-medium tabular-nums" : ""
                    } ${isMoney && row.tone === "out" ? "text-rose-700" : ""} ${
                      isMoney && row.tone === "in" ? "text-emerald-700" : ""
                    }`}
                  >
                    {isKind ? (
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          cell === "Gelir"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {cell}
                      </span>
                    ) : (
                      cell
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
