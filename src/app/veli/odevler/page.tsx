"use client"

import { Suspense, useEffect, useState, type ReactNode } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronDown } from "lucide-react"
import { ExamInsightsPanel } from "@/components/student-dashboard/exam-insights-panel"
import { useVeliStudent } from "@/components/veli/use-veli-student"
import {
  Pill,
  VeliEmpty,
  VeliError,
  VeliLoading,
  VeliPage,
  formatDate,
  type Tone,
} from "@/components/veli/veli-ui"
import { cn } from "@/lib/utils"

interface Homework {
  id: string
  title: string
  description: string
  dueDate: string
  subject?: string | null
  teacher?: { firstName: string; lastName: string } | null
  assignments: Array<{ studentId?: string; isCompleted: boolean; completedAt?: string | null }>
}

type Tab = "odev" | "sinav"

type HwState = { label: string; tone: Tone; meta: string; order: number }

function hwState(h: Homework, studentId: string, now: Date): HwState {
  const a = h.assignments.find((x) => !x.studentId || x.studentId === studentId)
  if (a?.isCompleted) {
    return { label: "Tamamlandı", tone: "green", meta: a.completedAt ? `Teslim edildi: ${formatDate(a.completedAt)}` : "Teslim edildi", order: 2 }
  }
  if (new Date(h.dueDate) < now) return { label: "Süre geçti", tone: "red", meta: `Teslim günü geçti: ${formatDate(h.dueDate)}`, order: 1 }
  return { label: "Bekliyor", tone: "amber", meta: `Teslim: ${formatDate(h.dueDate)}`, order: 0 }
}

/** Konu, başlık, alt bilgi ve sağda rozet; tıklayınca ayrıntı açılır. */
function Row({ subject, title, meta, right, children }: { subject?: string | null; title: string; meta: string; right: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 p-4 text-left"
      >
        <div className="min-w-0 flex-1">
          {subject ? <p className="text-sm text-slate-500">{subject}</p> : null}
          <p className="font-semibold text-slate-900">{title}</p>
          <p className="text-sm text-slate-500">{meta}</p>
        </div>
        {right}
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>
      {open ? <div className="space-y-2 border-t border-slate-100 px-4 py-3">{children}</div> : null}
    </div>
  )
}

function HomeworkList({ studentId }: { studentId: string }) {
  const [homeworks, setHomeworks] = useState<Homework[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError("")
    fetch(`/api/homework?studentId=${encodeURIComponent(studentId)}`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || "Ödevler yüklenemedi.")
        if (!cancelled) setHomeworks(Array.isArray(body.homeworks) ? body.homeworks : [])
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Ödevler yüklenemedi.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [studentId])

  if (loading) return <VeliLoading label="Ödevler yükleniyor…" />
  if (error) return <VeliError message={error} />

  const now = new Date()
  const list = homeworks
    .map((h) => ({ h, s: hwState(h, studentId, now) }))
    .sort((a, b) => {
      if (a.s.order !== b.s.order) return a.s.order - b.s.order
      const diff = new Date(a.h.dueDate).getTime() - new Date(b.h.dueDate).getTime()
      return a.s.order === 0 ? diff : -diff
    })
  if (list.length === 0) return <VeliEmpty title="Henüz ödev yok" message="Öğrencinize ödev verildiğinde burada görünür." />

  const counts = {
    pending: list.filter((x) => x.s.order === 0).length,
    overdue: list.filter((x) => x.s.order === 1).length,
    done: list.filter((x) => x.s.order === 2).length,
  }

  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "bekliyor", value: counts.pending, cls: "text-amber-700" },
          { label: "süresi geçti", value: counts.overdue, cls: "text-rose-700" },
          { label: "tamamlandı", value: counts.done, cls: "text-emerald-700" },
        ].map((b) => (
          <div key={b.label} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className={cn("text-2xl font-bold tabular-nums", b.cls)}>{b.value}</p>
            <p className="mt-1 text-sm text-slate-500">{b.label}</p>
          </div>
        ))}
      </div>
      <div className="space-y-3">
        {list.map(({ h, s }) => (
          <Row key={h.id} subject={h.subject} title={h.title} meta={s.meta} right={<Pill label={s.label} tone={s.tone} />}>
            {h.description ? <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">{h.description}</p> : null}
            <p className="text-sm text-slate-500">
              {[h.teacher ? `${h.teacher.firstName} ${h.teacher.lastName}` : null, `Son teslim ${formatDate(h.dueDate)}`]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </Row>
        ))}
      </div>
    </>
  )
}

function OdevSinavContent() {
  const veli = useVeliStudent()
  const router = useRouter()
  const params = useSearchParams()
  const tab: Tab = params.get("sekme") === "sinav" ? "sinav" : "odev"
  const name = veli.active ? `${veli.active.firstName} ${veli.active.lastName}` : null

  const setTab = (t: Tab) => router.replace(`/veli/odevler?sekme=${t}`, { scroll: false })

  return (
    <VeliPage title="Ödev ve sınav" subtitle={[name, veli.active?.grade].filter(Boolean).join(" · ") || undefined} veli={veli} width="max-w-5xl">
      <div role="tablist" className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {(
          [
            { key: "odev", label: "Ödevler" },
            { key: "sinav", label: "Sınavlar" },
          ] as const
        ).map((o) => {
          const on = o.key === tab
          return (
            <button
              key={o.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(o.key)}
              className={cn(
                "min-h-11 flex-1 rounded-lg text-sm transition-colors",
                on ? "border border-slate-200 bg-white font-semibold text-slate-900" : "font-medium text-slate-500 hover:text-slate-700"
              )}
            >
              {o.label}
            </button>
          )
        })}
      </div>

      {!veli.activeId ? (
        veli.loading ? <VeliLoading /> : <VeliEmpty title="Öğrenci bulunamadı" message="Lütfen okul idaresi ile iletişime geçin." />
      ) : tab === "odev" ? (
        <HomeworkList key={veli.activeId} studentId={veli.activeId} />
      ) : (
        <ExamInsightsPanel key={veli.activeId} studentId={veli.activeId} />
      )}
    </VeliPage>
  )
}

/** Veli: seçili öğrencinin ödevleri ve deneme sonuçları, üstte iki sekmeli tek ekran (mobil ile aynı). */
export default function VeliOdevSinavPage() {
  return (
    <Suspense fallback={<VeliLoading />}>
      <OdevSinavContent />
    </Suspense>
  )
}
