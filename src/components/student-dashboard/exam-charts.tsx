"use client"

import { useMemo, useState } from "react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts"
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react"
import type { ExamInsight, OutcomeInsight } from "@/lib/exams/student-insights"
import { cn } from "@/lib/utils"
import { ChartCard, Legend, TooltipBox } from "./primitives"
import { VIZ, longDate, nf, pct, shortDate, signed } from "./palette"

const axisTick = { fill: VIZ.axis, fontSize: 11 }

type TrendRow = {
  key: string
  label: string
  name: string
  date: string
  net: number
  avg: number | null
  ranking: number | null
  participants: number
  percentile: number | null
}

function toRows(exams: ExamInsight[]): TrendRow[] {
  return exams.map((e) => ({
    key: e.examId,
    label: shortDate(e.examDate),
    name: e.name,
    date: e.examDate,
    net: e.net,
    avg: e.avgNet,
    ranking: e.ranking,
    participants: e.participants,
    percentile: e.percentile,
  }))
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={cn("px-3 py-2 text-xs font-medium text-slate-500", right ? "text-right" : "text-left")}>{children}</th>
}
function Td({ children, right, className }: { children: React.ReactNode; right?: boolean; className?: string }) {
  return <td className={cn("px-3 py-2 text-sm text-slate-800", right && "text-right tabular-nums", className)}>{children}</td>
}

/** 1. Net gelişimi: öğrenci neti (vurgu) ve sınav ortalaması (bağlam). */
export function NetTrendChart({ exams, height = 280 }: { exams: ExamInsight[]; height?: number }) {
  const rows = toRows(exams)
  const table = (
    <table className="w-full">
      <thead className="border-b border-slate-200">
        <tr>
          <Th>Tarih</Th>
          <Th>Sınav</Th>
          <Th right>Net</Th>
          <Th right>Sınav ort.</Th>
          <Th right>Fark</Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r) => (
          <tr key={r.key}>
            <Td>{shortDate(r.date)}</Td>
            <Td>{r.name}</Td>
            <Td right>{nf.format(r.net)}</Td>
            <Td right>{r.avg != null ? nf.format(r.avg) : "—"}</Td>
            <Td right>{r.avg != null ? signed(r.net - r.avg) : "—"}</Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
  return (
    <ChartCard
      title="Net gelişimi"
      subtitle="Her deneme için öğrencinin toplam neti ve aynı denemedeki tüm öğrencilerin ortalaması"
      table={table}
    >
      <Legend
        items={[
          { label: "Öğrencinin neti", color: VIZ.student },
          { label: "Sınav ortalaması", color: VIZ.average, dashed: true },
        ]}
      />
      {rows.length < 2 ? (
        <p className="py-10 text-center text-sm text-slate-500">
          Gelişim çizgisi için en az iki yayınlanmış deneme gerekir. Şu an: {rows[0] ? `${nf.format(rows[0].net)} net` : "—"}
        </p>
      ) : (
        <div style={{ height }} role="img" aria-label="Net gelişimi çizgi grafiği; değerler için Tablo görünümünü kullanın">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={VIZ.grid} vertical={false} />
              <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: VIZ.grid }} interval="preserveStartEnd" />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
              <Tooltip
                cursor={{ stroke: VIZ.axis, strokeDasharray: "3 3" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null
                  const r = payload[0].payload as TrendRow
                  return (
                    <TooltipBox
                      title={
                        <>
                          {r.name}
                          <span className="block font-normal text-slate-500">{longDate(r.date)}</span>
                        </>
                      }
                      rows={[
                        { label: "Net", value: nf.format(r.net), color: VIZ.student },
                        ...(r.avg != null
                          ? [
                              { label: "Sınav ortalaması", value: nf.format(r.avg), color: VIZ.average, dashed: true },
                              { label: "Ortalamaya göre", value: signed(r.net - r.avg) },
                            ]
                          : []),
                        ...(r.ranking ? [{ label: "Sıra", value: `${r.ranking} / ${r.participants}` }] : []),
                      ]}
                    />
                  )
                }}
              />
              <Line
                type="monotone"
                dataKey="avg"
                stroke={VIZ.average}
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={{ r: 4, fill: VIZ.average, stroke: VIZ.surface, strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="net"
                stroke={VIZ.student}
                strokeWidth={2.5}
                dot={{ r: 4, fill: VIZ.student, stroke: VIZ.surface, strokeWidth: 2 }}
                activeDot={{ r: 6, fill: VIZ.student, stroke: VIZ.surface, strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  )
}

/** 2. Seçili sınavda ders bazında net: çubuk = öğrenci, dikey çizgi = sınav ortalaması. Ölçek: dersin soru sayısı. */
export function SectionComparison({ exam }: { exam: ExamInsight }) {
  const sections = exam.sections
  if (!sections.length) return null
  const strongest = [...sections].filter((s) => s.avgNet != null).sort((a, b) => b.net - b.avgNet! - (a.net - a.avgNet!))[0]
  const table = (
    <table className="w-full">
      <thead className="border-b border-slate-200">
        <tr>
          <Th>Ders</Th>
          <Th right>D</Th>
          <Th right>Y</Th>
          <Th right>B</Th>
          <Th right>Net</Th>
          <Th right>Ort.</Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {sections.map((s) => (
          <tr key={s.name}>
            <Td>{s.name}</Td>
            <Td right>{s.correct}</Td>
            <Td right>{s.wrong}</Td>
            <Td right>{s.blank}</Td>
            <Td right className="font-medium">{nf.format(s.net)}</Td>
            <Td right>{s.avgNet != null ? nf.format(s.avgNet) : "—"}</Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
  return (
    <ChartCard
      title="Ders bazında net"
      subtitle={`${exam.name} · ${longDate(exam.examDate)} · çubuk boyu dersin soru sayısına göre`}
      table={table}
    >
      <Legend
        items={[
          { label: "Öğrencinin neti", color: VIZ.student, square: true },
          { label: "Sınav ortalaması", color: VIZ.average },
        ]}
      />
      <ul className="space-y-3.5">
        {sections.map((s) => {
          const max = Math.max(1, s.correct + s.wrong + s.blank)
          const w = Math.max(0, Math.min(1, s.net / max))
          const avgPos = s.avgNet != null ? Math.max(0, Math.min(1, s.avgNet / max)) : null
          const diff = s.avgNet != null ? s.net - s.avgNet : null
          return (
            <li
              key={s.name}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[10rem_1fr_7.5rem]"
              title={`${s.name}: ${nf.format(s.net)} net (${s.correct} D, ${s.wrong} Y, ${s.blank} B)${s.avgNet != null ? ` · ortalama ${nf.format(s.avgNet)}` : ""}`}
            >
              <span className="row-start-1 truncate text-sm text-slate-700 sm:order-1 sm:row-start-auto">{s.name}</span>
              <div className="relative col-span-2 h-3 rounded-full bg-slate-100 sm:order-2 sm:col-span-1">
                <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${w * 100}%`, background: VIZ.student }} />
                {avgPos != null && (
                  <div
                    className="absolute -top-1 h-5 w-[2px] rounded-full"
                    style={{ left: `calc(${avgPos * 100}% - 1px)`, background: VIZ.average, boxShadow: `0 0 0 2px ${VIZ.surface}` }}
                    aria-hidden
                  />
                )}
              </div>
              <span className="row-start-1 text-right text-sm tabular-nums sm:order-3 sm:row-start-auto">
                <span className="font-semibold text-slate-900">{nf.format(s.net)}</span>
                <span className="text-slate-400"> / {max}</span>
                {diff != null && (
                  <span className={cn("ml-2 text-xs", diff >= 0 ? "text-emerald-700" : "text-red-700")}>{signed(diff)}</span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      {strongest && sections.length > 1 && (
        <p className="mt-4 text-xs text-slate-500">
          Ortalamaya göre en güçlü ders: <span className="font-medium text-slate-700">{strongest.name}</span>
        </p>
      )}
    </ChartCard>
  )
}

/** 3. Derslerde gelişim: her ders için küçük çizgi grafik (aynı ölçek değil, her ders kendi aralığında). */
export function SectionTrends({ exams }: { exams: ExamInsight[] }) {
  const names = useMemo(() => {
    const order: string[] = []
    for (const e of exams) for (const s of e.sections) if (!order.includes(s.name)) order.push(s.name)
    return order
  }, [exams])
  if (exams.length < 2 || names.length === 0) return null
  return (
    <ChartCard title="Derslerde gelişim" subtitle="Her ders kendi ölçeğinde; kesikli çizgi sınav ortalaması">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {names.map((name) => {
          const rows = exams
            .map((e) => {
              const s = e.sections.find((x) => x.name === name)
              return s ? { label: shortDate(e.examDate), exam: e.name, net: s.net, avg: s.avgNet } : null
            })
            .filter((r): r is NonNullable<typeof r> => r != null)
          const last = rows[rows.length - 1]
          const prev = rows[rows.length - 2]
          const delta = last && prev ? last.net - prev.net : null
          return (
            <div key={name} className="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-medium text-slate-800">{name}</span>
                <span className="text-sm tabular-nums">
                  <span className="font-semibold text-slate-900">{last ? nf.format(last.net) : "—"}</span>
                  {delta != null && (
                    <span className={cn("ml-1.5 text-xs", delta >= 0 ? "text-emerald-700" : "text-red-700")}>{signed(delta)}</span>
                  )}
                </span>
              </div>
              <div className="h-16" role="img" aria-label={`${name} net gelişimi`}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows} margin={{ top: 6, right: 4, bottom: 2, left: 4 }}>
                    <YAxis hide domain={["dataMin - 1", "dataMax + 1"]} />
                    <XAxis dataKey="label" hide />
                    <Tooltip
                      cursor={{ stroke: VIZ.axis, strokeDasharray: "3 3" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null
                        const r = payload[0].payload as (typeof rows)[number]
                        return (
                          <TooltipBox
                            title={`${name} · ${r.label}`}
                            rows={[
                              { label: "Net", value: nf.format(r.net), color: VIZ.student },
                              ...(r.avg != null ? [{ label: "Ortalama", value: nf.format(r.avg), color: VIZ.average, dashed: true }] : []),
                            ]}
                          />
                        )
                      }}
                    />
                    <Line dataKey="avg" stroke={VIZ.average} strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls isAnimationActive={false} />
                    <Line dataKey="net" stroke={VIZ.student} strokeWidth={2} dot={{ r: 2.5, fill: VIZ.student, strokeWidth: 0 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )
        })}
      </div>
    </ChartCard>
  )
}

/** 4. Doğru / yanlış / boş dağılımı: sınav başına parçalı çubuk, sayılar çubuk üzerinde. */
export function AnswerBreakdown({ exams }: { exams: ExamInsight[] }) {
  const rows = [...exams].reverse().slice(0, 8)
  if (!rows.length) return null
  return (
    <ChartCard title="Doğru, yanlış ve boş" subtitle="Son denemelerde soruların dağılımı (en yeni üstte)">
      <Legend
        items={[
          { label: "Doğru", color: VIZ.correct, square: true },
          { label: "Yanlış", color: VIZ.wrong, square: true },
          { label: "Boş", color: VIZ.blank, square: true },
        ]}
      />
      <ul className="space-y-3">
        {rows.map((e) => {
          const total = Math.max(1, e.correct + e.wrong + e.blank)
          const parts = [
            { key: "D", n: e.correct, color: VIZ.correct, text: "text-white" },
            { key: "Y", n: e.wrong, color: VIZ.wrong, text: "text-slate-900" },
            { key: "B", n: e.blank, color: VIZ.blank, text: "text-slate-700" },
          ]
          return (
            <li key={e.examId} title={`${e.name}: ${e.correct} doğru, ${e.wrong} yanlış, ${e.blank} boş`}>
              <div className="mb-1 flex justify-between text-xs text-slate-600">
                <span className="truncate">{e.name}</span>
                <span className="tabular-nums text-slate-500">{shortDate(e.examDate)}</span>
              </div>
              <div className="flex h-6 gap-[2px] overflow-hidden rounded-md">
                {parts
                  .filter((p) => p.n > 0)
                  .map((p) => (
                    <div
                      key={p.key}
                      className={cn("flex items-center justify-center text-[11px] font-semibold tabular-nums", p.text)}
                      style={{ width: `${(p.n / total) * 100}%`, background: p.color }}
                    >
                      {p.n / total >= 0.06 ? p.n : ""}
                    </div>
                  ))}
              </div>
            </li>
          )
        })}
      </ul>
    </ChartCard>
  )
}

/** 5. Yüzdelik dilim: ilk %X (küçük daha iyi) — eksen ters, iyi olan yukarıda. */
export function PercentileTrend({ exams }: { exams: ExamInsight[] }) {
  const rows = toRows(exams).filter((r) => r.percentile != null)
  if (rows.length === 0) return null
  const best = Math.min(...rows.map((r) => r.percentile!))
  const table = (
    <table className="w-full">
      <thead className="border-b border-slate-200">
        <tr>
          <Th>Sınav</Th>
          <Th right>Sıra</Th>
          <Th right>Dilim</Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r) => (
          <tr key={r.key}>
            <Td>{r.name}</Td>
            <Td right>{r.ranking ? `${r.ranking} / ${r.participants}` : "—"}</Td>
            <Td right>ilk %{nf.format(r.percentile!)}</Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
  return (
    <ChartCard
      title="Sınav içindeki yeri"
      subtitle={`Katılımcılar arasında yüzdelik dilim (ilk %X); en iyi: ilk %${nf.format(best)}`}
      table={table}
    >
      <div style={{ height: 200 }} role="img" aria-label="Yüzdelik dilim grafiği; değerler için Tablo görünümünü kullanın">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 14, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={VIZ.grid} vertical={false} />
            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: VIZ.grid }} interval="preserveStartEnd" />
            <YAxis
              reversed
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tickFormatter={(v: number) => `%${v}`}
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              width={48}
            />
            <ReferenceLine y={50} stroke={VIZ.average} strokeDasharray="3 3" />
            <Tooltip
              cursor={{ stroke: VIZ.axis, strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const r = payload[0].payload as TrendRow
                return (
                  <TooltipBox
                    title={r.name}
                    rows={[
                      { label: "Dilim", value: `ilk %${nf.format(r.percentile!)}`, color: VIZ.student },
                      ...(r.ranking ? [{ label: "Sıra", value: `${r.ranking} / ${r.participants}` }] : []),
                    ]}
                  />
                )
              }}
            />
            <Line
              dataKey="percentile"
              stroke={VIZ.student}
              strokeWidth={2.5}
              dot={{ r: 4, fill: VIZ.student, stroke: VIZ.surface, strokeWidth: 2 }}
              activeDot={{ r: 6 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-slate-500">Yukarısı daha iyi. Kesikli çizgi: sınıfın ortası (%50).</p>
    </ChartCard>
  )
}

/** 6. Geliştirilecek kazanımlar: başarı oranı çubuklu liste. */
export function OutcomeList({ outcomes, limit = 8 }: { outcomes: OutcomeInsight[]; limit?: number }) {
  const [showAll, setShowAll] = useState(false)
  if (!outcomes.length) {
    return (
      <ChartCard title="Kazanım başarısı" subtitle="Sorulara kazanım atanmış denemelerden">
        <p className="py-6 text-center text-sm text-slate-500">Yayınlanmış denemelerde kazanım bilgisi yok.</p>
      </ChartCard>
    )
  }
  const list = showAll ? outcomes : outcomes.slice(0, limit)
  return (
    <ChartCard
      title="Geliştirilecek kazanımlar"
      subtitle={`Tüm denemelerdeki sorulara göre doğru oranı, en düşükten (${outcomes.length} kazanım)`}
    >
      <ul className="space-y-3">
        {list.map((o, i) => (
          <li key={`${o.subject}-${o.topic}-${i}`} title={`${o.learningOutcome}: ${o.correct}/${o.total} doğru`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm text-slate-800">
                  {o.rate < 0.5 && <AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-amber-600" aria-label="Zayıf" />}
                  {o.topic}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {o.subject} · {o.learningOutcome}
                </p>
              </div>
              <span className="shrink-0 text-sm tabular-nums">
                <span className="font-semibold text-slate-900">{pct(o.rate)}</span>
                <span className="text-xs text-slate-400"> {o.correct}/{o.total}</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-slate-100">
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, o.rate * 100)}%`, background: VIZ.student }} />
            </div>
          </li>
        ))}
      </ul>
      {outcomes.length > limit && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-4 text-sm font-medium text-blue-700 hover:underline">
          {showAll ? "Daha az göster" : `Tümünü göster (${outcomes.length})`}
        </button>
      )}
    </ChartCard>
  )
}

/** 7. Sınav listesi: her satır açılır (ders tablosu + o denemedeki zayıf kazanımlar). */
export function ExamHistory({ exams }: { exams: ExamInsight[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const rows = [...exams].reverse()
  return (
    <ChartCard title="Tüm denemeler" subtitle={`${rows.length} yayınlanmış deneme`}>
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="border-y border-slate-200 bg-slate-50/70">
            <tr>
              <th className="w-8" />
              <Th>Sınav</Th>
              <Th>Tarih</Th>
              <Th right>D / Y / B</Th>
              <Th right>Net</Th>
              <Th right>Ortalama</Th>
              <Th right>Sıra</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const isOpen = open === e.examId
              return (
                <FragmentRow key={e.examId}>
                  <tr
                    className="cursor-pointer border-b border-slate-100 hover:bg-slate-50"
                    onClick={() => setOpen(isOpen ? null : e.examId)}
                    aria-expanded={isOpen}
                  >
                    <td className="pl-4 text-slate-400">
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </td>
                    <Td>
                      <span className="font-medium">{e.name}</span>
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{e.examType}</span>
                    </Td>
                    <Td>{longDate(e.examDate)}</Td>
                    <Td right>
                      {e.correct} / {e.wrong} / {e.blank}
                    </Td>
                    <Td right className="font-semibold">{nf.format(e.net)}</Td>
                    <Td right>{e.avgNet != null ? nf.format(e.avgNet) : "—"}</Td>
                    <Td right>{e.ranking ? `${e.ranking} / ${e.participants}` : "—"}</Td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-slate-100 bg-slate-50/50">
                      <td />
                      <td colSpan={6} className="px-3 py-4">
                        <div className="grid gap-6 lg:grid-cols-2">
                          <table className="w-full">
                            <thead>
                              <tr className="border-b border-slate-200">
                                <Th>Ders</Th>
                                <Th right>D</Th>
                                <Th right>Y</Th>
                                <Th right>B</Th>
                                <Th right>Net</Th>
                                <Th right>Ort.</Th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {e.sections.map((s) => (
                                <tr key={s.name}>
                                  <Td>{s.name}</Td>
                                  <Td right>{s.correct}</Td>
                                  <Td right>{s.wrong}</Td>
                                  <Td right>{s.blank}</Td>
                                  <Td right className="font-medium">{nf.format(s.net)}</Td>
                                  <Td right>{s.avgNet != null ? nf.format(s.avgNet) : "—"}</Td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <div>
                            <p className="mb-2 text-xs font-medium text-slate-500">Bu denemede %50 altında kalan kazanımlar</p>
                            {e.weakOutcomes.length === 0 ? (
                              <p className="text-sm text-slate-500">Yok.</p>
                            ) : (
                              <ul className="space-y-1.5 text-sm">
                                {e.weakOutcomes.slice(0, 8).map((o, i) => (
                                  <li key={i} className="flex justify-between gap-3">
                                    <span className="truncate text-slate-700">
                                      {o.subject} · {o.topic}
                                    </span>
                                    <span className="shrink-0 tabular-nums text-slate-500">
                                      {o.correct}/{o.total}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </FragmentRow>
              )
            })}
          </tbody>
        </table>
      </div>
    </ChartCard>
  )
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
