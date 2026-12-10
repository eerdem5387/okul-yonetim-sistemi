"use client"

import { useEffect, useMemo, useState } from "react"
import { Award, BarChart3, ClipboardList, Target } from "lucide-react"
import type { ExamInsight, StudentExamInsights } from "@/lib/exams/student-insights"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState, Segmented, StatTile } from "./primitives"
import {
  AnswerBreakdown,
  ExamHistory,
  NetTrendChart,
  OutcomeList,
  PercentileTrend,
  SectionComparison,
  SectionTrends,
} from "./exam-charts"
import { nf, signed } from "./palette"

const TYPE_LABELS: Record<string, string> = { LGS: "LGS", YKS: "YKS", KPSS: "KPSS", DENEME: "Deneme", DIGER: "Diğer" }

export function useExamInsights(studentId: string | null) {
  const [data, setData] = useState<StudentExamInsights | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!studentId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    fetch(`/api/students/${studentId}/exam-insights`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(body.error ?? "Sınav sonuçları alınamadı")
        return body as StudentExamInsights
      })
      .then((d) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [studentId])
  return { data, error, loading }
}

/** Seçili sınav türündeki denemeler (netler türler arasında karşılaştırılamaz). */
export function useTypeFilter(insights: StudentExamInsights | null) {
  const types = insights?.examTypes ?? []
  const latestType = insights?.exams[insights.exams.length - 1]?.examType ?? null
  const [type, setType] = useState<string | null>(null)
  const active = type && types.includes(type) ? type : latestType
  const exams = useMemo(() => (insights?.exams ?? []).filter((e) => e.examType === active), [insights, active])
  return { types, active, setType, exams }
}

export function ExamKpis({ exams }: { exams: ExamInsight[] }) {
  const last = exams[exams.length - 1]
  const prev = exams[exams.length - 2]
  const avg = exams.length ? exams.reduce((s, e) => s + e.net, 0) / exams.length : null
  const withPct = exams.filter((e) => e.percentile != null)
  const best = withPct.length ? withPct.reduce((b, e) => (e.percentile! < b.percentile! ? e : b)) : null
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile
        label="Son deneme neti"
        value={last ? nf.format(last.net) : "—"}
        delta={last && prev ? last.net - prev.net : null}
        deltaLabel={last && prev ? `${signed(last.net - prev.net)} önceki denemeye göre` : undefined}
        hint={last ? last.name : undefined}
        icon={<Target className="h-4 w-4" />}
      />
      <StatTile
        label="Ortalamaya göre"
        value={last?.avgNet != null ? signed(last.net - last.avgNet) : "—"}
        unit="net"
        hint={last?.avgNet != null ? `Sınav ortalaması ${nf.format(last.avgNet)}` : "Ortalama yok"}
        icon={<BarChart3 className="h-4 w-4" />}
      />
      <StatTile
        label="En iyi derece"
        value={
          best ? (
            <>
              <span className="mr-1 text-base font-medium text-slate-500">ilk</span>%{nf.format(best.percentile!)}
            </>
          ) : (
            "—"
          )
        }
        hint={best ? `${best.name}${best.ranking ? ` · ${best.ranking}. sıra` : ""}` : undefined}
        icon={<Award className="h-4 w-4" />}
      />
      <StatTile
        label="Ortalama net"
        value={avg != null ? nf.format(Math.round(avg * 100) / 100) : "—"}
        hint={`${exams.length} deneme`}
        icon={<ClipboardList className="h-4 w-4" />}
      />
    </div>
  )
}

/** Sınavlar sekmesinin tamamı (personel ve veli ortak). Veriyi kendisi yükler. */
export function ExamInsightsPanel({ studentId }: { studentId: string }) {
  return <ExamInsightsView state={useExamInsights(studentId)} />
}

/** Önceden yüklenmiş veriyle (pano aynı veriyi genel bakışta da kullanıyor). */
export function ExamInsightsView({ state }: { state: ReturnType<typeof useExamInsights> }) {
  const { data, error, loading } = state
  const { types, active, setType, exams } = useTypeFilter(data)
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null)
  const selected = exams.find((e) => e.examId === selectedExamId) ?? exams[exams.length - 1]

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    )
  }
  if (error) return <EmptyState title="Sınav sonuçları yüklenemedi">{error}</EmptyState>
  if (!data || data.exams.length === 0) {
    return (
      <EmptyState icon={<BarChart3 className="h-8 w-8" />} title="Henüz yayınlanmış deneme yok">
        Rehberlik birimi bir denemenin sonuçlarını yayınladığında grafikler burada görünür.
      </EmptyState>
    )
  }

  return (
    <div className="space-y-5">
      {types.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">Netler sınav türleri arasında karşılaştırılamaz; tür seçin.</p>
          <Segmented
            label="Sınav türü"
            value={active ?? ""}
            onChange={(v) => {
              setType(v)
              setSelectedExamId(null)
            }}
            options={types.map((t) => ({ value: t, label: TYPE_LABELS[t] ?? t }))}
          />
        </div>
      )}

      <ExamKpis exams={exams} />
      <NetTrendChart exams={exams} />

      <div className="grid gap-5 xl:grid-cols-5">
        <div className="xl:col-span-3">
          {selected && (
            <div className="space-y-2">
              {exams.length > 1 && (
                <label className="flex items-center justify-end gap-2 text-xs text-slate-500">
                  Deneme
                  <select
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
                    value={selected.examId}
                    onChange={(e) => setSelectedExamId(e.target.value)}
                  >
                    {[...exams].reverse().map((e) => (
                      <option key={e.examId} value={e.examId}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <SectionComparison exam={selected} />
            </div>
          )}
        </div>
        <div className="xl:col-span-2">
          <AnswerBreakdown exams={exams} />
        </div>
      </div>

      <SectionTrends exams={exams} />

      <div className="grid gap-5 xl:grid-cols-2">
        <PercentileTrend exams={exams} />
        <OutcomeList outcomes={data.outcomes} />
      </div>

      <ExamHistory exams={data.exams} />
    </div>
  )
}

/** Genel bakış için kısa sınav özeti: KPI'lar + net gelişimi. Yayınlanmış deneme yoksa hiçbir şey göstermez. */
export function ExamOverview({ studentId, onOpenDetails }: { studentId: string; onOpenDetails?: () => void }) {
  const state = useExamInsights(studentId)
  const { exams } = useTypeFilter(state.data)
  if (!state.data || exams.length === 0) return null
  return (
    <div className="space-y-4">
      <ExamKpis exams={exams} />
      <NetTrendChart exams={exams} height={240} />
      {onOpenDetails && (
        <button
          type="button"
          onClick={onOpenDetails}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <BarChart3 className="h-4 w-4" /> Ders bazında analiz, kazanımlar ve tüm denemeler
        </button>
      )}
    </div>
  )
}
