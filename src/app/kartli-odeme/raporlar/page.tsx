"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { notify } from "@/lib/notify"
import type { WalletReport } from "@/lib/wallet/reports"
import { api, CHANNEL_TR, errorMessage, formatTL, inputClass, todayKey, WalletShell } from "../shared"

type Report = WalletReport & { canExport: boolean }

const CHANNELS = ["VPOS", "CASH", "BANK_TRANSFER", "CARD_TERMINAL", "OTHER"] as const

function shiftDay(key: string, days: number) {
  const d = new Date(`${key}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function presets(today: string) {
  const [y, m] = today.split("-").map(Number)
  const monthStart = `${today.slice(0, 7)}-01`
  const prevMonthEnd = shiftDay(monthStart, -1)
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  // Eğitim yılı eylülde başlar
  const schoolYearStart = m >= 9 ? `${y}-09-01` : `${y - 1}-09-01`
  return [
    { label: "Bugün", from: today, to: today, bucket: "day" as const },
    { label: "Bu hafta", from: shiftDay(today, -weekday), to: today, bucket: "day" as const },
    { label: "Bu ay", from: monthStart, to: today, bucket: "day" as const },
    { label: "Geçen ay", from: `${prevMonthEnd.slice(0, 7)}-01`, to: prevMonthEnd, bucket: "day" as const },
    { label: "Eğitim yılı", from: schoolYearStart, to: today, bucket: "month" as const },
  ]
}

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]

function periodLabel(key: string) {
  if (key.length === 7) return `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`
  const [y, m, d] = key.split("-")
  return `${d}.${m}.${y}`
}

const tl = (k: number) => formatTL(k)
const lira = (k: number) => Math.round(k) / 100

export default function RaporlarPage() {
  return (
    <WalletShell
      title="Kartlı ödeme raporları"
      description="Alan cirosu, yüklemeler ve okulun velilere borcu (açık bakiye). Para tabloları hareket defterinden hesaplanır."
    >
      {() => <Reports />}
    </WalletShell>
  )
}

function Reports() {
  const today = todayKey()
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(today)
  const [bucket, setBucket] = useState<"day" | "month">("day")
  const [data, setData] = useState<Report | null>(null)
  const [loading, setLoading] = useState(false)
  const [productArea, setProductArea] = useState<string>("all")

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await api<Report>(`/api/wallet/reports?from=${from}&to=${to}&bucket=${bucket}`))
    } catch (e) {
      notify(errorMessage(e), "error")
    } finally {
      setLoading(false)
    }
  }, [from, to, bucket])

  useEffect(() => {
    void load()
  }, [load])

  const spName = useMemo(() => new Map((data?.salePoints ?? []).map((s) => [s.id, s.name])), [data])
  const areas = data?.salePoints ?? []

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Başlangıç</span>
          <input type="date" className={inputClass} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Bitiş</span>
          <input type="date" className={inputClass} value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Tablo</span>
          <select className={inputClass} value={bucket} onChange={(e) => setBucket(e.target.value as "day" | "month")}>
            <option value="day">Günlük</option>
            <option value="month">Aylık</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-1.5">
          {presets(today).map((p) => (
            <button
              key={p.label}
              className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
              onClick={() => {
                setFrom(p.from)
                setTo(p.to)
                setBucket(p.bucket)
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        {data?.canExport ? (
          <Button variant="outline" className="ml-auto" disabled={loading} onClick={() => void exportExcel(data)}>
            <Download className="mr-2 h-4 w-4" /> Excel
          </Button>
        ) : null}
      </div>

      {loading && !data ? <p className="text-sm text-slate-500">Hazırlanıyor…</p> : null}

      {data ? (
        <div className={loading ? "space-y-5 opacity-60" : "space-y-5"}>
          {data.unbalanced.length || data.current.ledgerMismatchCount ? (
            <div className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                {data.unbalanced.length ? <div>Bakiye eşitliği tutmayan dönemler: {data.unbalanced.map(periodLabel).join(", ")}</div> : null}
                {data.current.ledgerMismatchCount ? (
                  <div>{data.current.ledgerMismatchCount} cüzdanın bakiyesi hareket defteriyle uyuşmuyor. Sistem yöneticisine bildirin.</div>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Dönem başı bakiye" value={tl(data.totals.openingKurus)} />
            <Stat label="+ Yüklemeler" value={tl(data.totals.topUpsKurus)} />
            <Stat label="− Ciro (üç alan)" value={tl(data.totals.salesKurus)} />
            <Stat
              label="± Diğer"
              value={tl(data.totals.migrationKurus + data.totals.adjustKurus + data.totals.transferKurus - data.totals.refundKurus)}
              hint={`Aktarım ${tl(data.totals.migrationKurus)} · düzeltme ${tl(data.totals.adjustKurus)} · iade −${tl(data.totals.refundKurus)}`}
            />
            <Stat label="= Dönem sonu bakiye" value={tl(data.totals.closingKurus)} hint="Okulun velilere borcu" strong />
          </div>

          <Section title="Alanların karşılaştırması">
            <Table
              head={["Alan", "Net ciro", "Pay", "Satış", "Ortalama sepet", "Öğrenci", "İptal", "İnternetsiz"]}
              right={[1, 2, 3, 4, 5, 6, 7]}
              rows={areas.map((a) => {
                const net = data.totals.salesBySalePoint[a.id] ?? 0
                const s = data.sales.find((x) => x.salePointId === a.id)
                const share = data.totals.salesKurus ? Math.round((net / data.totals.salesKurus) * 1000) / 10 : 0
                return [
                  a.name,
                  tl(net),
                  `%${share.toLocaleString("tr-TR")}`,
                  String(s?.count ?? 0),
                  tl(s?.averageKurus ?? 0),
                  String(s?.studentCount ?? 0),
                  String(s?.voidedCount ?? 0),
                  String(s?.offlineCount ?? 0),
                ]
              })}
            />
            <p className="mt-2 text-xs text-slate-500">
              Net ciro hareket defterinden (iptaller düşülmüş); satış adedi ve ortalama, kasadaki satış zamanına göre. İnternetsiz kasada
              yapılıp sonradan gönderilen satış ciroda gönderildiği güne düşer.
            </p>
          </Section>

          <Section title={bucket === "month" ? "Aylık tablo (ay sonu)" : "Günlük tablo"}>
            <Table
              head={["Dönem", "Açılış", "Yükleme", ...areas.map((a) => a.name), "Diğer", "Kapanış"]}
              right={Array.from({ length: areas.length + 4 }, (_, i) => i + 1)}
              rows={data.rows.map((r) => [
                periodLabel(r.key),
                tl(r.openingKurus),
                tl(r.topUpsKurus),
                ...areas.map((a) => tl(r.salesBySalePoint[a.id] ?? 0)),
                tl(r.migrationKurus + r.adjustKurus + r.transferKurus - r.refundKurus),
                tl(r.closingKurus),
              ])}
              foot={[
                "Toplam",
                tl(data.totals.openingKurus),
                tl(data.totals.topUpsKurus),
                ...areas.map((a) => tl(data.totals.salesBySalePoint[a.id] ?? 0)),
                tl(data.totals.migrationKurus + data.totals.adjustKurus + data.totals.transferKurus - data.totals.refundKurus),
                tl(data.totals.closingKurus),
              ]}
            />
          </Section>

          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="Yüklemeler: kanal">
              <Table
                head={["Kanal", "Net tutar"]}
                right={[1]}
                rows={CHANNELS.filter((c) => data.totals.topUpsByChannel[c]).map((c) => [CHANNEL_TR[c] ?? c, tl(data.totals.topUpsByChannel[c])])}
                foot={["Toplam", tl(data.totals.topUpsKurus)]}
              />
            </Section>
            <Section title="Yüklemeler: personel">
              <Table
                head={["Yükleyen", "Adet", "Net tutar"]}
                right={[1, 2]}
                rows={data.topUpsByStaff.map((s) => [s.name, String(s.count), tl(s.totalKurus)])}
              />
            </Section>
          </div>

          <Section title="Saat bazında yoğunluk">
            <Hourly data={data} areas={areas} />
          </Section>

          <Section
            title="Ürün satışları"
            right={
              <select className={`${inputClass} w-auto`} value={productArea} onChange={(e) => setProductArea(e.target.value)}>
                <option value="all">Tüm alanlar</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            }
          >
            <Table
              head={["Ürün", "Alan", "Adet", "Tutar"]}
              right={[2, 3]}
              rows={data.products
                .filter((p) => productArea === "all" || p.salePointId === productArea)
                .slice(0, 200)
                .map((p) => [p.name, spName.get(p.salePointId) ?? "", p.quantity.toLocaleString("tr-TR"), tl(p.totalKurus)])}
            />
          </Section>

          <Section title="KDV dağılımı (muhasebe)">
            <Table
              head={["Alan", "KDV oranı", "KDV dahil", "KDV", "Matrah"]}
              right={[1, 2, 3, 4]}
              rows={data.vat
                .sort((a, b) => (spName.get(a.salePointId) ?? "").localeCompare(spName.get(b.salePointId) ?? "", "tr") || a.rate - b.rate)
                .map((v) => [spName.get(v.salePointId) ?? "", `%${v.rate}`, tl(v.grossKurus), tl(v.vatKurus), tl(v.netKurus)])}
            />
            <p className="mt-2 text-xs text-slate-500">Ürün fiyatları KDV dahildir; oran ürünün kategorisinden gelir. Mali müşavirle teyit edilmelidir.</p>
          </Section>

          <p className="text-xs text-slate-500">
            Şu an: bakiyesi olan {data.current.positiveCount} cüzdan ({tl(data.current.positiveKurus)}), eksi bakiyede {data.current.negativeCount}{" "}
            cüzdan ({tl(data.current.negativeKurus)}).
          </p>
        </div>
      ) : null}
    </div>
  )
}

function Hourly({ data, areas }: { data: Report; areas: { id: string; name: string }[] }) {
  const hours = [...new Set(data.hourly.map((h) => h.hour))].sort((a, b) => a - b)
  const max = Math.max(1, ...data.hourly.map((h) => h.count))
  if (!hours.length) return <p className="text-sm text-slate-500">Bu dönemde satış yok.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-slate-500">
          <tr>
            <th className="px-2 py-1">Saat</th>
            {areas.map((a) => (
              <th key={a.id} className="px-2 py-1">
                {a.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hours.map((h) => (
            <tr key={h} className="border-t border-slate-100">
              <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                {String(h).padStart(2, "0")}:00–{String(h + 1).padStart(2, "0")}:00
              </td>
              {areas.map((a) => {
                const cell = data.hourly.find((x) => x.hour === h && x.salePointId === a.id)
                return (
                  <td key={a.id} className="px-2 py-1.5">
                    {cell ? (
                      <div className="flex items-center gap-2">
                        <div className="h-2 rounded bg-teal-600" style={{ width: `${Math.max(4, (cell.count / max) * 120)}px` }} />
                        <span className="text-xs tabular-nums text-slate-700">
                          {cell.count} · {tl(cell.totalKurus)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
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

function Stat({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${strong ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white"}`}>
      <div className={`text-xs ${strong ? "text-slate-300" : "text-slate-500"}`}>{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
      {hint ? <div className={`mt-0.5 text-xs ${strong ? "text-slate-300" : "text-slate-500"}`}>{hint}</div> : null}
    </div>
  )
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">{title}</h3>
        {right}
      </div>
      {children}
    </div>
  )
}

function Table({ head, rows, foot, right = [] }: { head: string[]; rows: string[][]; foot?: string[]; right?: number[] }) {
  const align = (i: number) => (right.includes(i) ? "text-right tabular-nums" : "")
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={`px-3 py-2 whitespace-nowrap ${align(i)}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="border-t border-slate-100">
              {r.map((c, i) => (
                <td key={i} className={`px-3 py-1.5 whitespace-nowrap ${align(i)}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length ? (
            <tr>
              <td colSpan={head.length} className="px-3 py-4 text-center text-slate-500">
                Kayıt yok.
              </td>
            </tr>
          ) : null}
        </tbody>
        {foot ? (
          <tfoot className="border-t-2 border-slate-200 font-semibold">
            <tr>
              {foot.map((c, i) => (
                <td key={i} className={`px-3 py-2 whitespace-nowrap ${align(i)}`}>
                  {c}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  )
}

/** Excel: tutarlar sayı (TL) olarak yazılır, muhasebede toplanabilsin */
async function exportExcel(data: Report) {
  const XLSX = await import("xlsx")
  const wb = XLSX.utils.book_new()
  const sp = new Map(data.salePoints.map((s) => [s.id, s.name]))
  const areas = data.salePoints
  const t = data.totals
  const add = (name: string, rows: (string | number)[][]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name)

  add("Özet", [
    ["Dönem", `${periodLabel(data.from)} – ${periodLabel(data.to)}`],
    ["Dönem başı bakiye", lira(t.openingKurus)],
    ...CHANNELS.map((c) => [`Yükleme: ${CHANNEL_TR[c]}`, lira(t.topUpsByChannel[c] ?? 0)]),
    ["Yükleme toplamı", lira(t.topUpsKurus)],
    ...areas.map((a) => [`Ciro: ${a.name}`, lira(t.salesBySalePoint[a.id] ?? 0)]),
    ["Ciro toplamı", lira(t.salesKurus)],
    ["Eski sistemden aktarım", lira(t.migrationKurus)],
    ["Düzeltmeler", lira(t.adjustKurus)],
    ["Veliye iade", lira(t.refundKurus)],
    ["Kardeş aktarımı (net)", lira(t.transferKurus)],
    ["Dönem sonu bakiye (velilere borç)", lira(t.closingKurus)],
  ])
  add(data.bucket === "month" ? "Aylık" : "Günlük", [
    ["Dönem", "Açılış", ...CHANNELS.map((c) => `Yükleme ${CHANNEL_TR[c]}`), ...areas.map((a) => `Ciro ${a.name}`), "Aktarım", "Düzeltme", "İade", "Kardeş", "Kapanış"],
    ...data.rows.map((r) => [
      periodLabel(r.key),
      lira(r.openingKurus),
      ...CHANNELS.map((c) => lira(r.topUpsByChannel[c] ?? 0)),
      ...areas.map((a) => lira(r.salesBySalePoint[a.id] ?? 0)),
      lira(r.migrationKurus),
      lira(r.adjustKurus),
      lira(r.refundKurus),
      lira(r.transferKurus),
      lira(r.closingKurus),
    ]),
  ])
  add("Alanlar", [
    ["Alan", "Net ciro", "Satış", "Ortalama sepet", "Öğrenci", "İptal", "İnternetsiz"],
    ...areas.map((a) => {
      const s = data.sales.find((x) => x.salePointId === a.id)
      return [a.name, lira(t.salesBySalePoint[a.id] ?? 0), s?.count ?? 0, lira(s?.averageKurus ?? 0), s?.studentCount ?? 0, s?.voidedCount ?? 0, s?.offlineCount ?? 0]
    }),
  ])
  add("Personel", [
    ["Yükleyen", "Adet", "Net tutar", ...CHANNELS.map((c) => CHANNEL_TR[c])],
    ...data.topUpsByStaff.map((s) => [s.name, s.count, lira(s.totalKurus), ...CHANNELS.map((c) => lira(s.byChannel[c] ?? 0))]),
  ])
  add("Saatler", [
    ["Alan", "Saat", "Satış", "Tutar"],
    ...data.hourly
      .slice()
      .sort((a, b) => a.hour - b.hour)
      .map((h) => [sp.get(h.salePointId) ?? "", `${String(h.hour).padStart(2, "0")}:00`, h.count, lira(h.totalKurus)]),
  ])
  add("Ürünler", [["Alan", "Ürün", "Adet", "Tutar"], ...data.products.map((p) => [sp.get(p.salePointId) ?? "", p.name, p.quantity, lira(p.totalKurus)])])
  add("KDV", [
    ["Alan", "KDV oranı", "KDV dahil", "KDV", "Matrah"],
    ...data.vat.map((v) => [sp.get(v.salePointId) ?? "", v.rate, lira(v.grossKurus), lira(v.vatKurus), lira(v.netKurus)]),
  ])
  XLSX.writeFile(wb, `kartli-odeme-rapor-${data.from}_${data.to}.xlsx`)
}
