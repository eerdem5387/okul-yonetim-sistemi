"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { AlertTriangle } from "lucide-react"
import { cn } from "@/lib/utils"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { formatTL } from "@/lib/wallet/money"

export { formatTL }

export type SalePointDto = { id: string; code: string; name: string; isActive: boolean }

export type WalletOverview = {
  staffId: string
  superAdmin: boolean
  canEditSettings: boolean
  permissions: string[]
  settings: {
    enabled: boolean
    manualTopUpApprovalThreshold: number
    manualTopUpMax: number
    offlineDailyCap: number
    vposMin: number
    vposMax: number
    vposQuickAmounts: number[]
  }
  salePoints: SalePointDto[]
  pendingApprovals: number
  vposConfigured: boolean
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message)
  }
}

/** Personel oturumuyla JSON istek; hata mesajını sunucudan alır */
export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? "GET",
    headers: { ...staffAuthHeaders(), ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error || "İşlem tamamlanamadı.", res.status, data.code)
  return data as T
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "İşlem tamamlanamadı."
}

/** Formun iki kez gönderilmesine karşı istek anahtarı */
export function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function useWalletOverview() {
  const [overview, setOverview] = useState<WalletOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    try {
      setOverview(await api<WalletOverview>("/api/wallet/overview"))
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  const can = useCallback((key: string) => !!overview?.permissions.includes(key), [overview])
  return { overview, error, can, reload }
}

export const CHANNEL_TR: Record<string, string> = {
  VPOS: "Sanal POS",
  CASH: "Nakit",
  BANK_TRANSFER: "Havale / EFT",
  CARD_TERMINAL: "POS cihazı",
  OTHER: "Diğer",
  MIGRATION: "Eski sistemden",
}

export const ENTRY_TR: Record<string, string> = {
  OPENING: "Açılış bakiyesi",
  TOPUP: "Yükleme",
  TOPUP_VOID: "Yükleme iptali",
  SALE: "Harcama",
  SALE_VOID: "Harcama iptali",
  ADJUST: "Düzeltme",
  REFUND: "İade",
  TRANSFER_IN: "Kardeşten gelen",
  TRANSFER_OUT: "Kardeşe aktarılan",
}

export const TOPUP_STATUS_TR: Record<string, string> = {
  AWAITING_APPROVAL: "Onay bekliyor",
  PENDING: "Ödeme bekleniyor",
  COMPLETED: "Tamamlandı",
  VOIDED: "İptal edildi",
  FAILED: "Başarısız",
}

export const WALLET_STATUS_TR: Record<string, string> = {
  ACTIVE: "Açık",
  FROZEN: "Dondurulmuş",
  CLOSED: "Kapatıldı",
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return ""
  return new Date(value).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return ""
  return new Date(value).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })
}

export function todayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date())
}

export function StatusPill({ tone, children }: { tone: "green" | "amber" | "red" | "slate" | "blue"; children: React.ReactNode }) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    red: "bg-red-50 text-red-700 ring-red-200",
    slate: "bg-slate-100 text-slate-600 ring-slate-200",
    blue: "bg-blue-50 text-blue-700 ring-blue-200",
  }
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone])}>
      {children}
    </span>
  )
}

export function topUpTone(status: string): "green" | "amber" | "red" | "slate" {
  if (status === "COMPLETED") return "green"
  if (status === "AWAITING_APPROVAL" || status === "PENDING") return "amber"
  if (status === "VOIDED" || status === "FAILED") return "red"
  return "slate"
}

const TABS: { href: string; label: string; exact?: boolean; show: (o: WalletOverview, can: (k: string) => boolean) => boolean }[] = [
  { href: "/kartli-odeme", label: "Öğrenciler", exact: true, show: (_, can) => can("wallet.view") },
  { href: "/kartli-odeme/yuklemeler", label: "Yüklemeler", show: (_, can) => can("wallet.view") },
  { href: "/kartli-odeme/onay", label: "Onay bekleyenler", show: (_, can) => can("wallet.approve") },
  { href: "/kartli-odeme/toplu", label: "Excel ile yükleme", show: (_, can) => can("wallet.create") },
  { href: "/kartli-odeme/sanal-pos", label: "Kartla yüklemeler", show: (o, can) => o.vposConfigured && can("wallet.approve") },
  { href: "/kartli-odeme/kapanis", label: "Nakit kapanışı", show: (_, can) => can("wallet.create") || can("wallet.approve") },
  { href: "/kartli-odeme/raporlar", label: "Raporlar", show: (_, can) => can("wallet_reports.view") },
  { href: "/kartli-odeme/urunler", label: "Ürünler", show: (_, can) => can("wallet_products.view") },
  { href: "/kartli-odeme/kasalar", label: "Kasa bilgisayarları", show: (_, can) => can("wallet.approve") },
  { href: "/kartli-odeme/ayarlar", label: "Ayarlar", show: (o) => o.canEditSettings },
]

/** Sayfa başlığı, sekmeler ve modül kapalı uyarısı */
export function WalletShell({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
  children: (ctx: { overview: WalletOverview; can: (key: string) => boolean; reload: () => Promise<void> }) => React.ReactNode
}) {
  const pathname = usePathname()
  const { overview, error, can, reload } = useWalletOverview()
  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
        </div>
        {actions}
      </div>
      {overview ? (
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {TABS.filter((t) => t.show(overview, can)).map((tab) => {
            const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href)
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium transition",
                  active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                )}
              >
                {tab.label}
                {tab.href === "/kartli-odeme/onay" && overview.pendingApprovals > 0 ? (
                  <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 text-xs text-white">{overview.pendingApprovals}</span>
                ) : null}
              </Link>
            )
          })}
        </div>
      ) : null}
      {overview && !overview.settings.enabled ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {overview.superAdmin ? (
            <div>
              <strong>Test modu.</strong> Modül diğer personel ve veliler için kapalı; sistem yöneticisi olarak bakiye
              yükleme, kart tanımlama, limit ve kasa satışı dahil tüm işlemleri yapabilirsiniz. Bu işlemler gerçek kayıt
              olarak yazılır; testleri deneme öğrencisiyle yapın.
            </div>
          ) : (
            <div>
              Kartlı ödeme modülü henüz kullanıma açılmadı. Ekranları inceleyebilirsiniz; yükleme, kart tanımlama ve limit
              gibi işlemler modül açılana kadar kaydedilmez.
            </div>
          )}
        </div>
      ) : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {overview ? children({ overview, can, reload }) : !error ? <p className="text-sm text-slate-500">Yükleniyor…</p> : null}
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-slate-500">{hint}</span> : null}
    </label>
  )
}

export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
