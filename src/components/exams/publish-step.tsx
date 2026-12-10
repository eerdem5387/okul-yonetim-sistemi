"use client"

import { useEffect, useState } from "react"
import { Download, Loader2, Send, XCircle } from "lucide-react"
import { notify } from "@/lib/notify"
import { Button } from "@/components/ui/button"
import { StatBox } from "./confirm-dialog"
import { ResultsTable, averageNet } from "./results-table"
import { LockedNotice, Section } from "./step-shell"
import { downloadBlob, getAuthHeaders, PRIMARY_BTN, readJson, type ExamDetail } from "./shared"

interface Analytics {
  participantCount: number
  averageNet?: number | null
  sectionAverages?: Array<{ name: string; averageNet: number }>
  outcomeSummary: Array<{ subject: string; topic: string; learningOutcome: string; rate: number; correctCount: number; totalQuestions: number }>
  studentWeakness: Array<{ firstName: string; lastName: string; grade: string; weakOutcomes: Array<{ subject: string; topic: string; rate: number }> }>
}

export function PublishStep({
  exam,
  unresolvedCount,
  lockedReason,
  onPublish,
  onReject,
  onGoToReview,
}: {
  exam: ExamDetail
  unresolvedCount: number
  lockedReason?: string
  onPublish: () => void
  onReject: () => void
  onGoToReview: () => void
}) {
  const published = exam.status === "PUBLISHED" || exam.status === "ARCHIVED"
  const [analytics, setAnalytics] = useState<Analytics | null>(null)
  const [analyticsError, setAnalyticsError] = useState(false)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    if (exam.status !== "PUBLISHED") return
    let alive = true
    fetch(`/api/exams/${exam.id}/analytics`, { headers: getAuthHeaders() })
      .then(async (r) => {
        const d = await readJson<{ analytics?: Analytics }>(r)
        if (!alive) return
        if (r.ok && d.analytics) setAnalytics(d.analytics)
        else setAnalyticsError(true)
      })
      .catch(() => alive && setAnalyticsError(true))
    return () => {
      alive = false
    }
  }, [exam.id, exam.status])

  const downloadAnalytics = async () => {
    setDownloading(true)
    try {
      const res = await fetch(`/api/exams/${exam.id}/analytics/export`, { headers: getAuthHeaders() })
      if (!res.ok) {
        notify("Analiz indirilemedi", "error")
        return
      }
      await downloadBlob(res, `${exam.name}-kazanim-analizi.csv`)
    } finally {
      setDownloading(false)
    }
  }

  if (exam.status === "IN_REVIEW") {
    const avg = averageNet(exam.results)
    return (
      <div className="space-y-4">
        <Section title="Yayına hazır mı?" description="Yayınlanınca sonuçlar veli ve öğretmenlere görünür.">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <StatBox label="sonuç" value={exam.results.length} tone="purple" />
            <StatBox label="eşleşmeyen kağıt" value={unresolvedCount} tone={unresolvedCount ? "red" : "green"} />
            <StatBox label="ortalama net" value={avg != null ? avg.toFixed(2) : "—"} />
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button className={PRIMARY_BTN} onClick={onPublish}>
              <Send className="h-4 w-4" /> Yayınla
            </Button>
            {unresolvedCount > 0 && (
              <Button variant="outline" onClick={onGoToReview}>
                Eşleşmeyen kağıtlara bak
              </Button>
            )}
            <Button variant="outline" className="text-red-600" onClick={onReject}>
              <XCircle className="h-4 w-4" /> Reddet
            </Button>
          </div>
        </Section>
        <Section title={`Sonuçlar (${exam.results.length})`}>
          <ResultsTable exam={exam} />
        </Section>
      </div>
    )
  }

  if (!published) return <LockedNotice reason={lockedReason ?? "Sonuçlar kontrol edilince yayınlanır."} />

  return (
    <div className="space-y-4">
      <Section
        title="Kazanım analizi"
        actions={
          exam.status === "PUBLISHED" && (
            <Button size="sm" variant="outline" onClick={() => void downloadAnalytics()} disabled={downloading}>
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Excel (CSV)
            </Button>
          )
        }
      >
        {exam.status !== "PUBLISHED" ? (
          <p className="text-sm text-gray-600">Sınav arşivde.</p>
        ) : analyticsError ? (
          <p className="text-sm text-red-700">Analiz alınamadı.</p>
        ) : !analytics ? (
          <div className="flex justify-center p-6">
            <Loader2 className="h-6 w-6 animate-spin text-purple-600" />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <StatBox label="katılımcı" value={analytics.participantCount} />
              <StatBox label="ortalama net" value={analytics.averageNet != null ? analytics.averageNet.toFixed(2) : "—"} tone="purple" />
            </div>
            {!!analytics.sectionAverages?.length && (
              <div className="flex flex-wrap gap-2 text-sm">
                {analytics.sectionAverages.map((s) => (
                  <span key={s.name} className="rounded-lg bg-indigo-50 px-3 py-1 text-indigo-800">
                    {s.name}: {s.averageNet.toFixed(2)}
                  </span>
                ))}
              </div>
            )}
            {analytics.outcomeSummary.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-gray-900">En zayıf kazanımlar</h3>
                <ul className="space-y-2">
                  {analytics.outcomeSummary.slice(0, 15).map((o, i) => (
                    <li key={i} className="text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="min-w-0 truncate">
                          <span className="text-gray-500">{o.subject} / </span>
                          {o.topic}
                        </span>
                        <span className="shrink-0 font-medium">{(o.rate * 100).toFixed(0)}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                        <div className="h-full rounded-full bg-purple-500" style={{ width: `${Math.round(o.rate * 100)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-gray-500">Kazanım girilmediği için kazanım analizi yok.</p>
            )}
            {analytics.studentWeakness.some((s) => s.weakOutcomes.length > 0) && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-gray-900">Zayıf kazanımlı öğrenciler</h3>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {analytics.studentWeakness
                    .filter((s) => s.weakOutcomes.length > 0)
                    .slice(0, 20)
                    .map((s, i) => (
                      <li key={i} className="rounded-lg border p-3 text-sm">
                        <p className="font-medium">
                          {s.firstName} {s.lastName} <span className="font-normal text-gray-500">({s.grade})</span>
                        </p>
                        <ul className="mt-1 text-gray-600">
                          {s.weakOutcomes.slice(0, 5).map((w, j) => (
                            <li key={j}>
                              {w.subject} / {w.topic}: {(w.rate * 100).toFixed(0)}%
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Section>
      <Section title={`Sonuçlar (${exam.results.length})`}>
        <ResultsTable exam={exam} />
      </Section>
    </div>
  )
}
