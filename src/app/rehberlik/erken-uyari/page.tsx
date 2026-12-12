"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, Loader2 } from "lucide-react"
import { staffAuthHeaders } from "@/lib/permissions/client"
import type { EarlyWarningData } from "@/lib/students/early-warning"
import { ChartCard, EmptyState, Segmented } from "@/components/student-dashboard/primitives"

type Level = "high" | "medium" | "all"

const LEVEL_STYLE = {
  high: "bg-red-50 text-red-800 ring-red-200",
  medium: "bg-amber-50 text-amber-900 ring-amber-200",
  low: "bg-gray-50 text-gray-700 ring-gray-200",
} as const

function level(score: number): keyof typeof LEVEL_STYLE {
  return score >= 50 ? "high" : score >= 25 ? "medium" : "low"
}
const LEVEL_LABEL = { high: "Yüksek", medium: "Orta", low: "Düşük" } as const

const fmt = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })
const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 })

export default function EarlyWarningPage() {
  const [data, setData] = useState<EarlyWarningData | null>(null)
  const [error, setError] = useState("")
  const [classId, setClassId] = useState("")
  const [lvl, setLvl] = useState<Level>("high")

  useEffect(() => {
    fetch("/api/students/early-warning", { headers: staffAuthHeaders(), cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok) return setError(json.error || "Liste alınamadı")
        setData(json)
      })
      .catch(() => setError("Liste alınamadı"))
  }, [])

  const list = useMemo(() => {
    if (!data) return []
    return data.students.filter(
      (s) =>
        (!classId || s.classId === classId) &&
        (lvl === "all" ? s.score > 0 : lvl === "high" ? s.score >= 50 : s.score >= 25)
    )
  }, [data, classId, lvl])

  if (error) return <div className="p-6 text-sm text-red-700">{error}</div>
  if (!data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <AlertTriangle className="h-6 w-6 text-orange-600" aria-hidden />
          Erken Uyarı
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Risk puanı son 30 günün devamsızlığı ve artışı, son iki sınavdaki net düşüşü, sınıfın alt %20&apos;sinde olma, teslim edilmeyen
          ödevler ve olumsuz görüşlerden hesaplanır (0–100). 50 ve üstü yüksek risktir; rehberlik sorumlusu bu öğrencilerle 7 gün içinde
          görüşmediğinde hatırlatma alır.
        </p>
      </div>

      <ChartCard title="Sınıf karşılaştırması" subtitle="Risk dağılımı ve sınıfın girdiği son yayınlanmış sınavın net ortalaması">
        {data.comparison.length === 0 ? (
          <EmptyState title="Sınıf yok" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500">
                  <th className="py-2 font-medium">Sınıf</th>
                  <th className="py-2 text-right font-medium">Öğrenci</th>
                  <th className="py-2 text-right font-medium">Yüksek risk</th>
                  <th className="py-2 text-right font-medium">Orta risk</th>
                  <th className="py-2 text-right font-medium">Ort. risk</th>
                  <th className="py-2 pl-4 font-medium">Son sınav</th>
                  <th className="py-2 text-right font-medium">Net ort.</th>
                </tr>
              </thead>
              <tbody>
                {data.comparison.map((c) => (
                  <tr
                    key={c.classId}
                    className={`cursor-pointer border-t border-gray-100 hover:bg-gray-50 ${classId === c.classId ? "bg-blue-50" : ""}`}
                    onClick={() => setClassId(classId === c.classId ? "" : c.classId)}
                  >
                    <td className="py-2 font-medium text-gray-900">{c.className}</td>
                    <td className="py-2 text-right tabular-nums">{c.students}</td>
                    <td className="py-2 text-right tabular-nums">{c.high || "—"}</td>
                    <td className="py-2 text-right tabular-nums">{c.medium || "—"}</td>
                    <td className="py-2 text-right tabular-nums">{c.avgRisk}</td>
                    <td className="py-2 pl-4 text-gray-700">
                      {c.lastExam ? (
                        <>
                          {c.lastExam.name} <span className="text-gray-500">· {fmt(`${c.lastExam.date}T00:00:00Z`)}</span>
                        </>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {c.lastExam?.avgNet != null ? (
                        <>
                          {nf.format(c.lastExam.avgNet)} <span className="text-xs text-gray-500">({c.lastExam.participants})</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-gray-500">Bir sınıfa tıklayınca aşağıdaki liste o sınıfa süzülür.</p>
          </div>
        )}
      </ChartCard>

      <ChartCard
        title="Öğrenciler"
        subtitle={`${list.length} öğrenci`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="h-9 rounded-md border border-gray-300 bg-white px-2 text-sm"
              aria-label="Sınıf"
            >
              <option value="">Tüm sınıflar</option>
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <Segmented
              label="Risk"
              value={lvl}
              options={[
                { value: "high", label: "Yüksek" },
                { value: "medium", label: "Orta ve üstü" },
                { value: "all", label: "Puanı olan herkes" },
              ]}
              onChange={setLvl}
            />
          </div>
        }
      >
        {list.length === 0 ? (
          <EmptyState title="Bu süzgece uyan öğrenci yok" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {list.map((s) => {
              const l = level(s.score)
              return (
                <li key={s.id}>
                  <Link href={`/students/${s.id}`} className="flex flex-wrap items-start gap-3 py-3 hover:bg-gray-50 sm:flex-nowrap">
                    <span className={`w-20 shrink-0 rounded-lg px-2 py-1 text-center text-sm font-semibold ring-1 ${LEVEL_STYLE[l]}`}>
                      {s.score}
                      <span className="block text-[11px] font-medium">{LEVEL_LABEL[l]}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-gray-900">
                        {s.name} <span className="font-normal text-gray-500">· {s.className}</span>
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {s.reasons.map((r, i) => (
                          <span key={i} className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-700">
                            {r.text}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-gray-500">
                      {s.lastContact ? (
                        <>
                          Son {s.lastContactKind === "meeting" ? "veli görüşmesi" : "görüş"}
                          <span className="block text-gray-700">{fmt(s.lastContact)}</span>
                        </>
                      ) : (
                        "Görüşme kaydı yok"
                      )}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </ChartCard>
    </div>
  )
}
