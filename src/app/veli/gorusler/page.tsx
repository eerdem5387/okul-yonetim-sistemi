"use client"

import { useEffect, useState } from "react"
import { useVeliStudent } from "@/components/veli/use-veli-student"
import {
  COMMENT_TYPE_LABELS,
  departmentLabel,
  Pill,
  VeliEmpty,
  VeliError,
  VeliLoading,
  VeliPage,
  formatDate,
} from "@/components/veli/veli-ui"

interface StudentComment {
  id: string
  commentType: string
  category: string | null
  content: string
  isPositive: boolean
  createdAt: string
  staff: {
    firstName: string
    lastName: string
    department: string
    subject: string | null
  }
}

/** Veli: öğretmen ve rehberlik ekibinin seçili öğrenci hakkındaki görüşleri. */
export default function VeliGoruslerPage() {
  const veli = useVeliStudent()
  const [comments, setComments] = useState<StudentComment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!veli.activeId) {
      if (!veli.loading) setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError("")
    fetch(`/api/student-comments?studentId=${encodeURIComponent(veli.activeId)}`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || "Görüşler yüklenemedi.")
        if (!cancelled) setComments(Array.isArray(body.comments) ? body.comments : [])
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Görüşler yüklenemedi.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [veli.activeId, veli.loading])

  const name = veli.active ? `${veli.active.firstName} ${veli.active.lastName}` : "Öğrenci"

  return (
    <VeliPage title="Öğretmen görüşleri" subtitle={`${name} hakkında öğretmen ve rehberlik ekibinin görüşleri`} veli={veli} width="max-w-3xl">
      {loading ? <VeliLoading /> : null}
      {!loading && error ? <VeliError message={error} /> : null}
      {!loading && !error && comments.length === 0 ? (
        <VeliEmpty title="Henüz görüş bulunmuyor" message="Öğretmen veya rehberlik ekibi görüş eklediğinde burada görüntülenecektir." />
      ) : null}
      {!loading && !error
        ? comments.map((c) => (
            <article key={c.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap gap-2">
                <Pill label={c.isPositive ? "Olumlu" : "Gelişmeli"} tone={c.isPositive ? "green" : "orange"} />
                <Pill label={COMMENT_TYPE_LABELS[c.commentType] ?? c.commentType} tone="blue" />
                {c.category ? <Pill label={c.category} /> : null}
              </div>
              <p className="whitespace-pre-line text-base leading-relaxed text-slate-800">{c.content}</p>
              <p className="text-sm text-slate-500">
                {c.staff.firstName} {c.staff.lastName} · {departmentLabel(c.staff.department)}
                {c.staff.subject ? ` · ${c.staff.subject}` : ""} · {formatDate(c.createdAt)}
              </p>
            </article>
          ))
        : null}
    </VeliPage>
  )
}
