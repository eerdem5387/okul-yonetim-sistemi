"use client"

import { useMemo, useState } from "react"
import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import type { ExamDetail } from "./shared"

export function averageNet(results: ExamDetail["results"]): number | null {
  const nets = results.map((r) => r.netScore).filter((n): n is number => n != null)
  return nets.length ? nets.reduce((a, b) => a + b, 0) / nets.length : null
}

/** Öğrenci sonuçları tablosu (aramalı) */
export function ResultsTable({ exam }: { exam: ExamDetail }) {
  const [q, setQ] = useState("")
  const hasBooklet = exam.questions.some((x) => x.bookletVariant && x.bookletVariant !== "A")
  const sectionNames = exam.sections.map((s) => s.name)
  const rows = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("tr-TR")
    return t
      ? exam.results.filter((r) => `${r.student.firstName} ${r.student.lastName} ${r.student.grade}`.toLocaleLowerCase("tr-TR").includes(t))
      : exam.results
  }, [q, exam.results])

  if (exam.results.length === 0) return <p className="text-sm text-gray-500">Henüz sonuç yok.</p>

  return (
    <div className="space-y-2">
      <div className="relative max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <Input className="h-9 pl-9" placeholder="Öğrenci ara" aria-label="Sonuçlarda öğrenci ara" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="max-h-[32rem] overflow-auto rounded-lg border">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="sticky top-0 bg-gray-50 text-gray-500">
            <tr>
              <th className="p-2 text-right">Sıra</th>
              <th className="p-2 text-left">Öğrenci</th>
              <th className="p-2 text-left">Sınıf</th>
              {hasBooklet && <th className="p-2 text-center">Kit.</th>}
              {sectionNames.map((n) => (
                <th key={n} className="whitespace-nowrap p-2 text-right">
                  {n}
                </th>
              ))}
              <th className="whitespace-nowrap p-2 text-right">D / Y / B</th>
              <th className="p-2 text-right">Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2 text-right text-gray-500">{r.ranking ?? "—"}</td>
                <td className="whitespace-nowrap p-2">
                  {r.student.firstName} {r.student.lastName}
                </td>
                <td className="p-2">{r.student.grade}</td>
                {hasBooklet && <td className="p-2 text-center">{r.bookletVariant ?? "A"}</td>}
                {sectionNames.map((n) => (
                  <td key={n} className="p-2 text-right">
                    {r.scores?.sections?.find((s) => s.name === n)?.net.toFixed(2) ?? "—"}
                  </td>
                ))}
                <td className="whitespace-nowrap p-2 text-right text-gray-600">
                  {r.correctCount ?? 0} / {r.wrongCount ?? 0} / {r.blankCount ?? 0}
                </td>
                <td className="p-2 text-right font-semibold">{r.netScore?.toFixed(2) ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
