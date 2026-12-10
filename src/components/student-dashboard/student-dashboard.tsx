"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import {
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquare,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react"
import type { StaffDepartment } from "@prisma/client"
import { STAFF_DEPARTMENT_LABELS } from "@/lib/hr/constants"
import { Skeleton } from "@/components/ui/skeleton"
import {
  StudentAttendancePanel,
  type AttendanceByKind,
  type StudentAttendanceRecord,
} from "@/components/students/student-attendance-panel"
import { cn } from "@/lib/utils"
import { EmptyState, Segmented, StatTile } from "./primitives"
import { ExamInsightsView, ExamKpis, useExamInsights, useTypeFilter } from "./exam-insights-panel"
import { NetTrendChart } from "./exam-charts"
import { longDate } from "./palette"

export type DashboardData = {
  student: {
    id: string
    firstName: string
    lastName: string
    grade: string
    classAssignments?: Array<{ class: { name: string } }>
  }
  statistics: {
    homeworkCompletionRate: number
    totalHomeworks: number
    completedHomeworks: number
    pendingHomeworks: number
    attendanceRate: number
    totalAttendances: number
    presentCount: number
    absentCount: number
    lateCount: number
    excusedCount: number
    attendanceByKind?: AttendanceByKind
    totalComments: number
    positiveComments: number
    negativeComments: number
    totalActivities: number
    verifiedActivities: number
    activityAcademicYear?: { id: string; name: string } | null
  }
  recentData: {
    homeworks: Array<{
      id: string
      isCompleted: boolean
      completedAt: string | null
      homework: {
        id: string
        title: string
        description: string | null
        dueDate: string
        subject: string | null
        teacher?: { firstName: string; lastName: string } | null
      }
    }>
    attendances: StudentAttendanceRecord[]
    comments: Array<{
      id: string
      commentType: string
      content: string
      isPositive: boolean
      createdAt: string
      staff: { firstName: string; lastName: string; department: string }
    }>
    activities: Array<{
      id: string
      type: string
      title: string
      description: string | null
      activityDate: string
      location: string | null
      organizer: string | null
      isVerified: boolean
    }>
  }
}

type Period = "30days" | "thisMonth" | "all"
type TabId = "genel" | "sinavlar" | "yoklama" | "odevler" | "gorusler" | "faaliyetler"

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "30days", label: "Son 30 gün" },
  { value: "thisMonth", label: "Bu ay" },
  { value: "all", label: "Tümü" },
]

const COMMENT_TYPES: Record<string, string> = { ACADEMIC: "Akademik", BEHAVIORAL: "Davranış", GENERAL: "Genel" }

function initials(first: string, last: string) {
  return `${first.trim()[0] ?? ""}${last.trim()[0] ?? ""}`.toLocaleUpperCase("tr-TR")
}

export function useStudentDashboard(studentId: string | null, period: Period) {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!studentId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    fetch(`/api/students/${studentId}/dashboard?period=${period}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(body.error ?? "Öğrenci bilgileri alınamadı")
        return body as DashboardData
      })
      .then((d) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [studentId, period])
  return { data, error, loading }
}

function Section({ title, icon, action, children }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
          {icon && <span className="text-slate-400">{icon}</span>}
          {title}
        </h3>
        {action}
      </header>
      {children}
    </section>
  )
}

function HomeworkList({ items, limit }: { items: DashboardData["recentData"]["homeworks"]; limit?: number }) {
  const list = limit ? items.slice(0, limit) : items
  if (!list.length) return <p className="py-6 text-center text-sm text-slate-500">Bu dönemde ödev yok.</p>
  const now = Date.now()
  return (
    <ul className="divide-y divide-slate-100">
      {list.map((h) => {
        const overdue = !h.isCompleted && new Date(h.homework.dueDate).getTime() < now
        return (
          <li key={h.id} className="flex items-start gap-3 py-3">
            {h.isCompleted ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Tamamlandı" />
            ) : (
              <Clock className={cn("mt-0.5 h-4 w-4 shrink-0", overdue ? "text-red-600" : "text-amber-600")} aria-label={overdue ? "Gecikti" : "Bekliyor"} />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">{h.homework.title}</p>
              <p className="text-xs text-slate-500">
                {[h.homework.subject, h.homework.teacher ? `${h.homework.teacher.firstName} ${h.homework.teacher.lastName}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="shrink-0 text-right text-xs">
              <p className={cn("font-medium", h.isCompleted ? "text-emerald-700" : overdue ? "text-red-700" : "text-amber-700")}>
                {h.isCompleted ? "Tamamlandı" : overdue ? "Gecikti" : "Bekliyor"}
              </p>
              <p className="text-slate-500">Son gün {longDate(h.homework.dueDate)}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function CommentList({ items, limit }: { items: DashboardData["recentData"]["comments"]; limit?: number }) {
  const list = limit ? items.slice(0, limit) : items
  if (!list.length) return <p className="py-6 text-center text-sm text-slate-500">Bu dönemde görüş yok.</p>
  return (
    <ul className="space-y-3">
      {list.map((c) => (
        <li key={c.id} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
          <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                c.isPositive ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"
              )}
            >
              {c.isPositive ? <ThumbsUp className="h-3 w-3" /> : <ThumbsDown className="h-3 w-3" />}
              {c.isPositive ? "Olumlu" : "Gelişim alanı"}
            </span>
            <span className="text-slate-500">{COMMENT_TYPES[c.commentType] ?? c.commentType}</span>
            <span className="ml-auto text-slate-400">{longDate(c.createdAt)}</span>
          </div>
          <p className="text-sm leading-relaxed text-slate-800">{c.content}</p>
          <p className="mt-1.5 text-xs text-slate-500">
            {c.staff.firstName} {c.staff.lastName} · {STAFF_DEPARTMENT_LABELS[c.staff.department as StaffDepartment] ?? c.staff.department}
          </p>
        </li>
      ))}
    </ul>
  )
}

function ActivityList({ items }: { items: DashboardData["recentData"]["activities"] }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-slate-500">Bu akademik yılda faaliyet yok.</p>
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((a) => (
        <li key={a.id} className="flex items-start gap-3 py-3">
          <Award className={cn("mt-0.5 h-4 w-4 shrink-0", a.isVerified ? "text-violet-600" : "text-slate-300")} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900">
              {a.title}
              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-normal text-slate-600">{a.type}</span>
            </p>
            {a.description && <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{a.description}</p>}
            <p className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500">
              {a.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {a.location}
                </span>
              )}
              {a.organizer && <span>{a.organizer}</span>}
              <span>{a.isVerified ? "Onaylandı" : "Onay bekliyor"}</span>
            </p>
          </div>
          <span className="shrink-0 text-xs text-slate-500">{longDate(a.activityDate)}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Ortak öğrenci panosu (personel). `headerAction`: başlık sağındaki alan (ör. öğrenci detayına git).
 */
export function StudentDashboard({
  studentId,
  headerAction,
  initialTab = "genel",
  showHeader = true,
}: {
  studentId: string
  headerAction?: ReactNode
  initialTab?: TabId
  showHeader?: boolean
}) {
  const [period, setPeriod] = useState<Period>("30days")
  const [tab, setTab] = useState<TabId>(initialTab)
  const { data, error, loading } = useStudentDashboard(studentId, period)
  const insights = useExamInsights(studentId)
  const { exams } = useTypeFilter(insights.data)

  if (error) return <EmptyState title="Öğrenci bilgileri yüklenemedi">{error}</EmptyState>
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    )
  }

  const { student, statistics: st, recentData } = data
  const className = student.classAssignments?.[0]?.class.name ?? null
  const tabs: Array<{ id: TabId; label: string; count?: number }> = [
    { id: "genel", label: "Genel bakış" },
    { id: "sinavlar", label: "Sınavlar", count: insights.data?.exams.length },
    { id: "yoklama", label: "Yoklama" },
    { id: "odevler", label: "Ödevler", count: st.totalHomeworks },
    { id: "gorusler", label: "Görüşler", count: st.totalComments },
    { id: "faaliyetler", label: "Faaliyetler", count: st.totalActivities },
  ]

  return (
    <div className={cn("space-y-5", loading && "opacity-70 transition-opacity")}>
      {showHeader && (
        <header className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-lg font-semibold text-white">
            {initials(student.firstName, student.lastName)}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-semibold tracking-tight text-slate-900">
              {student.firstName} {student.lastName}
            </h2>
            <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-slate-500">
              <span>{className ?? `${student.grade}. sınıf`}</span>
              {st.activityAcademicYear && <span>{st.activityAcademicYear.name}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Dönem" value={period} onChange={setPeriod} options={PERIODS} />
            {headerAction}
          </div>
        </header>
      )}

      <nav className="-mx-1 flex gap-1 overflow-x-auto border-b border-slate-200 px-1" aria-label="Pano bölümleri">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
              tab === t.id ? "border-slate-900 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"
            )}
          >
            {t.label}
            {t.count != null && t.count > 0 && (
              <span className="rounded-full bg-slate-100 px-1.5 text-[11px] tabular-nums text-slate-600">{t.count}</span>
            )}
          </button>
        ))}
      </nav>

      {tab === "genel" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Devam"
              value={st.totalAttendances ? `%${st.attendanceRate}` : "—"}
              hint={st.totalAttendances ? `${st.absentCount} devamsız · ${st.lateCount} geç` : "Bu dönemde yoklama yok"}
              icon={<CalendarCheck className="h-4 w-4" />}
            />
            <StatTile
              label="Ödev tamamlama"
              value={st.totalHomeworks ? `%${st.homeworkCompletionRate}` : "—"}
              hint={st.totalHomeworks ? `${st.pendingHomeworks} bekleyen / ${st.totalHomeworks}` : "Bu dönemde ödev yok"}
              icon={<BookOpen className="h-4 w-4" />}
            />
            <StatTile
              label="Görüşler"
              value={st.totalComments}
              hint={`${st.positiveComments} olumlu · ${st.negativeComments} gelişim alanı`}
              icon={<MessageSquare className="h-4 w-4" />}
            />
            <StatTile
              label="Faaliyetler"
              value={st.totalActivities}
              hint={`${st.verifiedActivities} onaylı`}
              icon={<Award className="h-4 w-4" />}
            />
          </div>

          {insights.data && insights.data.exams.length > 0 ? (
            <>
              <ExamKpis exams={exams} />
              <div className="grid gap-5 xl:grid-cols-3">
                <div className="xl:col-span-2">
                  <NetTrendChart exams={exams} height={240} />
                </div>
                <Section
                  title="Son görüşler"
                  icon={<MessageSquare className="h-4 w-4" />}
                  action={
                    st.totalComments > 3 ? (
                      <button type="button" className="text-xs font-medium text-blue-700 hover:underline" onClick={() => setTab("gorusler")}>
                        Tümü
                      </button>
                    ) : null
                  }
                >
                  <CommentList items={recentData.comments} limit={3} />
                </Section>
              </div>
              <button
                type="button"
                onClick={() => setTab("sinavlar")}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <BarChart3 className="h-4 w-4" /> Ders bazında analiz, kazanımlar ve tüm denemeler
              </button>
            </>
          ) : (
            <Section title="Son görüşler" icon={<MessageSquare className="h-4 w-4" />}>
              <CommentList items={recentData.comments} limit={3} />
            </Section>
          )}

          <Section
            title="Ödevler"
            icon={<BookOpen className="h-4 w-4" />}
            action={
              st.totalHomeworks > 5 ? (
                <button type="button" className="text-xs font-medium text-blue-700 hover:underline" onClick={() => setTab("odevler")}>
                  Tümü
                </button>
              ) : null
            }
          >
            <HomeworkList items={recentData.homeworks} limit={5} />
          </Section>
        </div>
      )}

      {tab === "sinavlar" && <ExamInsightsView state={insights} />}

      {tab === "yoklama" && (
        <Section title="Yoklama" icon={<CalendarCheck className="h-4 w-4" />}>
          <StudentAttendancePanel
            attendances={recentData.attendances}
            byKind={st.attendanceByKind}
            overallRate={st.totalAttendances ? st.attendanceRate : undefined}
            presentCount={st.presentCount}
            totalCount={st.totalAttendances}
          />
        </Section>
      )}

      {tab === "odevler" && (
        <Section title="Ödevler" icon={<BookOpen className="h-4 w-4" />}>
          <HomeworkList items={recentData.homeworks} />
        </Section>
      )}

      {tab === "gorusler" && (
        <Section title="Görüşler" icon={<MessageSquare className="h-4 w-4" />}>
          <CommentList items={recentData.comments} />
        </Section>
      )}

      {tab === "faaliyetler" && (
        <Section
          title={st.activityAcademicYear ? `Faaliyetler · ${st.activityAcademicYear.name}` : "Faaliyetler"}
          icon={<Award className="h-4 w-4" />}
        >
          <ActivityList items={recentData.activities} />
        </Section>
      )}
    </div>
  )
}

export function StudentDetailLink({ studentId }: { studentId: string }) {
  return (
    <Link
      href={`/students/${studentId}`}
      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
    >
      Öğrenci kartı <ExternalLink className="h-3.5 w-3.5" />
    </Link>
  )
}
