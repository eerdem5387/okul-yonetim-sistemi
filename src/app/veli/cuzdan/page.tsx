"use client"

import { useEffect, useState } from "react"
import { useVeliStudent } from "@/components/veli/use-veli-student"
import { Pill, VeliCard, VeliEmpty, VeliError, VeliLoading, VeliPage } from "@/components/veli/veli-ui"
import { cn } from "@/lib/utils"

type Summary = {
  walletStatus: "ACTIVE" | "FROZEN" | "CLOSED"
  paymentCode: string | null
  balanceKurus: number
  today: { spentKurus: number; totalLimitKurus: number | null; totalRemainingKurus: number | null }
  salePoints: { id: string; name: string; spentTodayKurus: number; limitKurus: number | null; remainingKurus: number | null }[]
  cards: { id: string; label: string; status: "ACTIVE" | "LOST" | "CANCELLED" }[]
}

type HistoryDay = {
  dayKey: string
  spentKurus: number
  loadedKurus: number
  bySalePoint: { name: string; spentKurus: number }[]
  entries: {
    id: string
    label: string
    at: string
    amountKurus: number
    balanceAfterKurus: number
    salePointName: string | null
    channelLabel: string | null
    items: { name: string; quantity: number; lineKurus: number }[]
  }[]
}

function tl(kurus: number) {
  const sign = kurus < 0 ? "−" : ""
  const abs = Math.abs(kurus)
  return `${sign}${Math.floor(abs / 100).toLocaleString("tr-TR")},${String(abs % 100).padStart(2, "0")} ₺`
}

const CARD_STATUS = { ACTIVE: "Kullanımda", LOST: "Kayıp (kapalı)", CANCELLED: "İptal" } as const

/**
 * Veli: cüzdanın salt okunur görünümü. Limit, kayıp kart ve bildirim ayarları mobil uygulamadadır.
 */
export default function VeliCuzdanPage() {
  const veli = useVeliStudent()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [history, setHistory] = useState<HistoryDay[]>([])
  const [days, setDays] = useState(30)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    if (!veli.activeId) {
      if (!veli.loading) setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError("")
    const q = `studentId=${encodeURIComponent(veli.activeId)}`
    Promise.all([
      fetch(`/api/parents/wallet?${q}`, { cache: "no-store" }),
      fetch(`/api/parents/wallet/history?${q}&days=${days}`, { cache: "no-store" }),
    ])
      .then(async ([a, b]) => {
        const [sa, hb] = await Promise.all([a.json().catch(() => ({})), b.json().catch(() => ({}))])
        if (!a.ok) throw new Error(sa.error || "Cüzdan yüklenemedi.")
        if (!b.ok) throw new Error(hb.error || "Hareketler yüklenemedi.")
        if (!cancelled) {
          setSummary(sa as Summary)
          setHistory(Array.isArray(hb.days) ? hb.days : [])
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Cüzdan yüklenemedi.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [veli.activeId, veli.loading, days])

  const name = veli.active ? `${veli.active.firstName} ${veli.active.lastName}` : "Öğrenci"

  return (
    <VeliPage
      title="Cüzdan"
      subtitle={`${name} için kantin, kafeterya ve oyun salonu harcamaları. Limit, kayıp kart ve bildirim ayarlarını mobil uygulamadan yapabilirsiniz.`}
      veli={veli}
      width="max-w-3xl"
    >
      {loading ? <VeliLoading /> : null}
      {!loading && error ? <VeliError message={error} /> : null}
      {!loading && !error && summary ? (
        <>
          <VeliCard>
            <div className="text-sm text-slate-500">Bakiye</div>
            <div className="text-4xl font-bold tracking-tight text-slate-900">{tl(summary.balanceKurus)}</div>
            {summary.walletStatus !== "ACTIVE" ? (
              <div className="mt-2">
                <Pill label={summary.walletStatus === "FROZEN" ? "Cüzdan donduruldu" : "Cüzdan kapatıldı"} tone="red" />
              </div>
            ) : null}
            <p className="mt-2 text-sm text-slate-600">
              Bugün harcanan {tl(summary.today.spentKurus)}
              {summary.today.totalRemainingKurus !== null ? ` · bugün kalan limit ${tl(summary.today.totalRemainingKurus)}` : ""}
            </p>
            {summary.paymentCode ? (
              <p className="mt-3 text-sm text-slate-600">
                Havale/EFT ile yüklerken açıklamaya <strong className="text-slate-900">{summary.paymentCode}</strong> kodunu yazın.
              </p>
            ) : null}
          </VeliCard>

          <VeliCard title="Bugün ve günlük limitler">
            <div className="divide-y divide-slate-100">
              <div className="flex justify-between py-2 text-sm">
                <span className="text-slate-600">Toplam günlük limit</span>
                <span className="font-medium">{summary.today.totalLimitKurus === null ? "Limit yok" : tl(summary.today.totalLimitKurus)}</span>
              </div>
              {summary.salePoints.map((sp) => (
                <div key={sp.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span className="text-slate-600">{sp.name}</span>
                  <span>
                    bugün {tl(sp.spentTodayKurus)}
                    <span className="text-slate-500">
                      {" "}
                      · limit {sp.limitKurus === null ? "yok" : `${tl(sp.limitKurus)} (kalan ${tl(sp.remainingKurus ?? 0)})`}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </VeliCard>

          <VeliCard title="Kartlar">
            {summary.cards.length === 0 ? (
              <p className="text-sm text-slate-500">Öğrenciye henüz kart verilmemiş.</p>
            ) : (
              <ul className="space-y-2">
                {summary.cards.map((c) => (
                  <li key={c.id} className="flex items-center justify-between text-sm">
                    <span>Kart {c.label}</span>
                    <Pill label={CARD_STATUS[c.status]} tone={c.status === "ACTIVE" ? "green" : "red"} />
                  </li>
                ))}
              </ul>
            )}
          </VeliCard>

          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-2 text-base font-semibold text-slate-900">Hareketler</h2>
            {[7, 30, 90].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setDays(n)}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm",
                  days === n ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700"
                )}
              >
                Son {n} gün
              </button>
            ))}
          </div>
          {history.length === 0 ? <VeliEmpty title="Bu dönemde hareket yok" /> : null}
          {history.map((d) => (
            <section key={d.dayKey} className="rounded-2xl border border-slate-200 bg-white">
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-3 p-4 text-left"
                onClick={() => setOpen(open === d.dayKey ? null : d.dayKey)}
              >
                <span className="flex-1 font-medium text-slate-900">
                  {new Date(`${d.dayKey}T12:00:00+03:00`).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })}
                </span>
                {d.spentKurus ? <span className="font-semibold">−{tl(d.spentKurus)}</span> : null}
                {d.loadedKurus ? <span className="font-semibold text-emerald-700">+{tl(d.loadedKurus)}</span> : null}
                {d.bySalePoint.length ? (
                  <span className="w-full text-sm text-slate-500">{d.bySalePoint.map((r) => `${r.name} ${tl(r.spentKurus)}`).join(" · ")}</span>
                ) : null}
              </button>
              {open === d.dayKey ? (
                <ul className="divide-y divide-slate-100 border-t border-slate-100 px-4">
                  {d.entries.map((e) => (
                    <li key={e.id} className="py-3 text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="font-medium">
                          {new Date(e.at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })} ·{" "}
                          {e.salePointName ?? e.label}
                        </span>
                        <span className={cn("font-semibold", e.amountKurus > 0 && "text-emerald-700")}>
                          {e.amountKurus > 0 ? "+" : ""}
                          {tl(e.amountKurus)}
                        </span>
                      </div>
                      <div className="text-slate-500">
                        {e.items.length
                          ? e.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")
                          : `${e.label}${e.channelLabel ? ` · ${e.channelLabel}` : ""}`}
                      </div>
                      <div className="text-xs text-slate-400">Sonraki bakiye {tl(e.balanceAfterKurus)}</div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </>
      ) : null}
    </VeliPage>
  )
}
