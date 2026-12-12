"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ExamOverview } from "@/components/student-dashboard/exam-insights-panel"
import {
  StudentAttendancePanel,
  type AttendanceByKind,
  type StudentAttendanceRecord,
} from "@/components/students/student-attendance-panel"
import { useVeliStudent } from "@/components/veli/use-veli-student"
import {
  ACTIVITY_TYPE_LABELS,
  COMMENT_TYPE_LABELS,
  Pill,
  VeliCard,
  VeliEmpty,
  VeliError,
  VeliLoading,
  VeliPage,
  formatDate,
  localDateString,
  type Tone,
} from "@/components/veli/veli-ui"
import { cn } from "@/lib/utils"

interface DashboardData {
  student: { id: string; firstName: string; lastName: string; grade: string }
  statistics: {
    homeworkCompletionRate: number
    totalHomeworks: number
    completedHomeworks: number
    pendingHomeworks: number
    attendanceRate: number
    totalAttendances: number
    presentCount: number
    attendanceByKind?: AttendanceByKind
    averageScore: number
    totalExams: number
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
        dueDate: string
        subject: string | null
        teacher?: { firstName: string; lastName: string }
      }
    }>
    attendances: StudentAttendanceRecord[]
    examResults: Array<{ id: string }>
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
      activityDate: string
      location: string | null
      isVerified: boolean
    }>
  }
}

type TodayStatus = { tone: "green" | "red" | "amber" | "indigo"; title: string; detail: string }

/** Bugünkü yoklama durumu: önce gelmedi, sonra geç, sonra izinli, sonra geldi (mobil ile aynı). */
function todayStatus(records: StudentAttendanceRecord[]): TodayStatus | null {
  const today = localDateString()
  const list = records.filter((r) => {
    const d = new Date(r.date)
    return !Number.isNaN(d.getTime()) && localDateString(d) === today
  })
  if (list.length === 0) return null
  const absent = list.filter((r) => r.status === "ABSENT")
  if (absent.length) return { tone: "red", title: "Bugün derste yok olarak işaretlendi", detail: absent.map((r) => r.lessonName).join(", ") }
  const late = list.find((r) => r.status === "LATE")
  if (late) return { tone: "amber", title: "Bugün geç geldi", detail: late.lessonName }
  const excused = list.find((r) => r.status === "EXCUSED")
  if (excused && !list.some((r) => r.status === "PRESENT")) return { tone: "indigo", title: "Bugün izinli", detail: excused.lessonName }
  const first = list[list.length - 1]
  return {
    tone: "green",
    title: "Okulda",
    detail: `${first.lessonName}${first.startTime ? ` · ${first.startTime}` : ""} yoklamasında “geldi”`,
  }
}

const STATUS_CLASSES: Record<TodayStatus["tone"], string> = {
  green: "border-green-200 bg-green-50 text-green-900",
  red: "border-red-200 bg-red-50 text-red-800",
  amber: "border-amber-200 bg-amber-50 text-amber-900",
  indigo: "border-indigo-200 bg-indigo-50 text-indigo-800",
}

const BOX_TONES: Record<"green" | "amber" | "red" | "slate", string> = {
  green: "text-emerald-700",
  amber: "text-amber-700",
  red: "text-rose-700",
  slate: "text-slate-900",
}

function SummaryBox({ value, label, tone, href }: { value: string | number; label: string; tone: keyof typeof BOX_TONES; href: string }) {
  return (
    <Link
      href={href}
      className="rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 hover:bg-slate-50"
    >
      <p className={cn("text-2xl font-bold tabular-nums sm:text-3xl", BOX_TONES[tone])}>{value}</p>
      <p className="mt-1 text-sm text-slate-500">{label}</p>
    </Link>
  )
}

function todayLabel(d: Date) {
  return d.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })
}

export default function VeliPanelPage() {
  const veli = useVeliStudent()
  const [data, setData] = useState<DashboardData | null>(null)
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
    fetch(`/api/students/${veli.activeId}/dashboard`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || "Öğrenci bilgisi yüklenemedi.")
        if (!cancelled) setData(body)
      })
      .catch((e) => {
        if (!cancelled) {
          setData(null)
          setError(e instanceof Error ? e.message : "Öğrenci bilgisi yüklenemedi.")
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [veli.activeId, veli.loading])

  const now = new Date()
  const name = data
    ? `${data.student.firstName} ${data.student.lastName}`
    : veli.active
      ? `${veli.active.firstName} ${veli.active.lastName}`
      : "Öğrencim"
  const status = data ? todayStatus(data.recentData.attendances) : null
  const upcoming = data
    ? data.recentData.homeworks
        .filter((h) => !h.isCompleted)
        .sort((a, b) => new Date(a.homework.dueDate).getTime() - new Date(b.homework.dueDate).getTime())
    : []
  const lastComment = data?.recentData.comments[0]
  const stats = data?.statistics

  return (
    <VeliPage
      title={name}
      subtitle={[data?.student.grade ?? veli.active?.grade, todayLabel(now)].filter(Boolean).join(" · ")}
      veli={veli}
    >
      {loading ? <VeliLoading /> : null}
      {!loading && error ? <VeliError message={error} /> : null}
      {!loading && !error && !data ? (
        <VeliEmpty title="Öğrenci bilgisi bulunamadı" message="Lütfen okul idaresi ile iletişime geçin." />
      ) : null}

      {!loading && data && stats ? (
        <>
          {status ? (
            <div role="status" className={cn("rounded-2xl border p-4", STATUS_CLASSES[status.tone])}>
              <p className="text-base font-semibold">{status.title}</p>
              <p className="mt-0.5 text-sm">{status.detail}</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
              Bugün için henüz yoklama kaydı yok.
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <SummaryBox
              value={`%${stats.attendanceRate}`}
              label="devam oranı"
              tone={stats.attendanceRate >= 95 ? "green" : stats.attendanceRate >= 85 ? "amber" : "red"}
              href="/veli/yoklama"
            />
            <SummaryBox
              value={stats.pendingHomeworks}
              label="bekleyen ödev"
              tone={stats.pendingHomeworks > 0 ? "amber" : "green"}
              href="/veli/odevler?sekme=odev"
            />
            <SummaryBox value={stats.averageScore} label="sınav ort." tone="slate" href="/veli/odevler?sekme=sinav" />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <VeliCard title="Bekleyen ödevler" href="/veli/odevler?sekme=odev">
              {upcoming.length === 0 ? (
                <p className="text-sm text-slate-500">Bekleyen ödev yok.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {upcoming.slice(0, 4).map((hw) => {
                    const overdue = new Date(hw.homework.dueDate) < now
                    return (
                      <li key={hw.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-slate-900">{hw.homework.title}</p>
                          <p className="text-sm text-slate-500">
                            {hw.homework.subject ? `${hw.homework.subject} · ` : ""}Teslim: {formatDate(hw.homework.dueDate)}
                          </p>
                        </div>
                        <Pill label={overdue ? "Süre geçti" : "Bekliyor"} tone={overdue ? "red" : "amber"} />
                      </li>
                    )
                  })}
                </ul>
              )}
            </VeliCard>

            <VeliCard
              title="Son öğretmen görüşü"
              href="/veli/gorusler"
              badge={
                lastComment ? (
                  <Pill
                    label={lastComment.isPositive ? "Olumlu" : COMMENT_TYPE_LABELS[lastComment.commentType] ?? "Gelişmeli"}
                    tone={lastComment.isPositive ? "green" : "amber"}
                  />
                ) : undefined
              }
            >
              {lastComment ? (
                <>
                  <p className="text-[15px] leading-relaxed text-slate-800">{lastComment.content}</p>
                  <p className="mt-2 text-sm text-slate-500">
                    {lastComment.staff.firstName} {lastComment.staff.lastName} · {formatDate(lastComment.createdAt)}
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-500">Henüz görüş eklenmedi.</p>
              )}
            </VeliCard>
          </div>

          <VeliCard title="Son yoklamalar" href="/veli/yoklama">
            <StudentAttendancePanel
              attendances={data.recentData.attendances}
              byKind={stats.attendanceByKind}
              overallRate={stats.attendanceRate}
              presentCount={stats.presentCount}
              totalCount={stats.totalAttendances}
              limit={5}
              emptyText="Henüz yoklama kaydı yok."
            />
          </VeliCard>

          <VeliCard title="Deneme sonuçları" href="/veli/odevler?sekme=sinav" action="Ayrıntılı analiz">
            {data.recentData.examResults.length === 0 ? (
              <p className="text-sm text-slate-500">Henüz yayımlanmış deneme sonucu yok.</p>
            ) : (
              <ExamOverview studentId={data.student.id} />
            )}
          </VeliCard>

          {data.recentData.activities.length > 0 ? (
            <VeliCard
              title="IB faaliyetleri"
              badge={<Pill label={`${stats.verifiedActivities} doğrulanmış`} tone="green" />}
            >
              <ul className="divide-y divide-slate-100">
                {data.recentData.activities.slice(0, 3).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-900">{a.title}</p>
                      <p className="text-sm text-slate-500">
                        {ACTIVITY_TYPE_LABELS[a.type] ?? a.type} · {formatDate(a.activityDate)}
                        {a.location ? ` · ${a.location}` : ""}
                      </p>
                    </div>
                    <Pill label={a.isVerified ? "Doğrulandı" : "Bekliyor"} tone={(a.isVerified ? "green" : "amber") as Tone} />
                  </li>
                ))}
              </ul>
              {stats.activityAcademicYear ? (
                <p className="mt-3 text-xs text-slate-500">{stats.activityAcademicYear.name} akademik yılı</p>
              ) : null}
            </VeliCard>
          ) : null}
        </>
      ) : null}
    </VeliPage>
  )
}
