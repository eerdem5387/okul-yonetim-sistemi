"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle,
  Clock,
  DoorOpen,
  GraduationCap,
  Loader2,
  NotebookText,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { getAuthHeaders } from "@/components/hr/hr-utils"
import { DAY_NAMES } from "@/lib/schedules/lesson-slots"
import { isLateEntry } from "@/lib/attendance/late"

export type SessionStudent = { id: string; firstName: string; lastName: string; grade: string }

type Base = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  title: string
  room: string | null
  notes?: string | null
}

type GradeInfo = {
  /** Öğrencilerin gerçek düzeyleri, ör. "6–7. sınıf" */
  gradeBadge: string | null
  gradeBreakdown: { grade: number; count: number }[]
}

export type MyScheduleItem =
  | (Base & {
      kind: "CLASS"
      class: { id: string; name: string; grade: number; section: string }
      students: SessionStudent[]
    })
  | (Base &
      GradeInfo & { kind: "STUDY_GROUP"; topic: string | null; gradeLabel: string; students: SessionStudent[] })
  | (Base & GradeInfo & { kind: "CLUB"; groupName: string | null; gradeLabel: string; students: SessionStudent[] })
  | (Base & {
      kind: "DENEME"
      grade: number
      gradeBadge: string
      studentCount: number
      otherProctors: { name: string; room: string | null }[]
    })

export const KIND_TEXT: Record<MyScheduleItem["kind"], string> = {
  CLASS: "Ders",
  STUDY_GROUP: "ÖÇG",
  CLUB: "Kulüp",
  DENEME: "Deneme gözetmenliği",
}

const KIND_BADGE: Record<MyScheduleItem["kind"], string> = {
  CLASS: "bg-blue-100 text-blue-800",
  STUDY_GROUP: "bg-violet-100 text-violet-800",
  CLUB: "bg-amber-100 text-amber-900",
  DENEME: "bg-rose-100 text-rose-800",
}

/** Etüt öğesinin sınıf düzeyi rozeti; ders için null. */
export function itemGradeBadge(item: MyScheduleItem): string | null {
  return item.kind === "CLASS" ? null : item.gradeBadge
}

/** Programdaki öğenin alt başlığı (sınıf / grup / düzey). */
export function itemSubtitle(item: MyScheduleItem): string {
  if (item.kind === "CLASS") return item.class.name
  if (item.kind === "STUDY_GROUP") return item.topic || item.gradeLabel
  if (item.kind === "CLUB") return item.groupName || item.gradeLabel
  return `${item.grade}. sınıf`
}

type Status = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED"
const STATUS: { id: Status; label: string; on: string; icon: typeof CheckCircle }[] = [
  { id: "PRESENT", label: "Geldi", on: "border-emerald-300 bg-emerald-50 text-emerald-800", icon: CheckCircle },
  { id: "ABSENT", label: "Gelmedi", on: "border-rose-300 bg-rose-50 text-rose-800", icon: XCircle },
  { id: "LATE", label: "Geç", on: "border-amber-300 bg-amber-50 text-amber-900", icon: Clock },
  { id: "EXCUSED", label: "İzinli", on: "border-sky-300 bg-sky-50 text-sky-800", icon: AlertCircle },
]

export function localDateString(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Bugünden geriye, verilen hafta gününe denk gelen son n tarih (bugün dahil). */
function recentDates(dayOfWeek: number, n = 4): string[] {
  const out: string[] = []
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  const jsDay = dayOfWeek % 7
  while (d.getDay() !== jsDay) d.setDate(d.getDate() - 1)
  for (let i = 0; i < n; i++) {
    out.push(localDateString(d))
    d.setDate(d.getDate() - 7)
  }
  return out
}

function dateChipLabel(dateStr: string): string {
  if (dateStr === localDateString()) return "Bugün"
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })
}

/** Etütteki öğrencilerin düzeyleri: "6. sınıf 5 · 7. sınıf 4"; öğrenci yoksa grubun tanımlı düzeyi. */
function GradeLevels({ item }: { item: GradeInfo & { gradeLabel: string } }) {
  if (item.gradeBreakdown.length === 0) return <>{item.gradeLabel}</>
  return (
    <span className="flex flex-wrap gap-1">
      {item.gradeBreakdown.map((g) => (
        <span key={g.grade} className="rounded-md bg-white px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-gray-200">
          {g.grade}. sınıf <span className="text-gray-500">· {g.count} öğrenci</span>
        </span>
      ))}
    </span>
  )
}

function InfoRow({ icon: Icon, label, children }: { icon: typeof Clock; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">{label}</p>
        <div className="text-sm text-gray-900">{children}</div>
      </div>
    </div>
  )
}

export function TeacherSessionDialog({
  item,
  teacherId,
  initialTab,
  onClose,
  onSaved,
}: {
  item: MyScheduleItem | null
  teacherId: string
  initialTab: "students" | "attendance"
  onClose: () => void
  onSaved?: () => void
}) {
  const canAttend = !!item && item.kind !== "DENEME"
  const [tab, setTab] = useState<"students" | "attendance">(initialTab)
  const dates = useMemo(() => (item ? recentDates(item.dayOfWeek) : []), [item])
  const [date, setDate] = useState("")
  const [query, setQuery] = useState("")
  const [statuses, setStatuses] = useState<Record<string, Status>>({})
  const [loadingAtt, setLoadingAtt] = useState(false)
  const [taken, setTaken] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null)

  const students = useMemo(() => (item && item.kind !== "DENEME" ? item.students : []), [item])
  const activeDate = date || dates[0] || ""
  const activeTab = canAttend ? tab : "students"

  const loadAttendance = useCallback(async () => {
    if (!item || item.kind === "DENEME" || !activeDate) return
    setLoadingAtt(true)
    setMessage(null)
    const next: Record<string, Status> = {}
    for (const s of item.students) next[s.id] = "PRESENT"
    let found = false
    try {
      const params = new URLSearchParams({ date: activeDate, teacherId, kind: item.kind })
      if (item.kind === "CLASS") params.set("scheduleId", item.id)
      if (item.kind === "STUDY_GROUP") params.set("studyGroupSessionId", item.id)
      if (item.kind === "CLUB") params.set("clubScheduleId", item.id)
      const res = await fetch(`/api/attendance?${params}`, { headers: getAuthHeaders(), cache: "no-store" })
      if (res.ok) {
        const data = await res.json()
        for (const row of Array.isArray(data.attendances) ? data.attendances : []) {
          if (row.studentId && row.status) {
            next[row.studentId] = row.status
            found = true
          }
        }
      }
    } finally {
      setStatuses(next)
      setTaken(found)
      setLoadingAtt(false)
    }
  }, [item, activeDate, teacherId])

  useEffect(() => {
    if (activeTab === "attendance") void loadAttendance()
  }, [activeTab, loadAttendance])

  const counts = useMemo(() => {
    const c: Record<Status, number> = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 }
    for (const s of students) c[statuses[s.id] ?? "PRESENT"]++
    return c
  }, [students, statuses])

  const q = query.trim().toLocaleLowerCase("tr-TR")
  const shown = q
    ? students.filter((s) => `${s.firstName} ${s.lastName}`.toLocaleLowerCase("tr-TR").includes(q))
    : students

  const save = async () => {
    if (!item || item.kind === "DENEME") return
    setSaving(true)
    setMessage(null)
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: item.kind,
          teacherId,
          date: activeDate,
          lessonName: item.kind === "CLUB" && item.groupName ? `${item.title} · ${item.groupName}` : item.title,
          startTime: item.startTime,
          endTime: item.endTime,
          scheduleId: item.kind === "CLASS" ? item.id : null,
          classId: item.kind === "CLASS" ? item.class.id : null,
          studyGroupSessionId: item.kind === "STUDY_GROUP" ? item.id : null,
          clubScheduleId: item.kind === "CLUB" ? item.id : null,
          attendances: students.map((s) => ({ studentId: s.id, status: statuses[s.id] ?? "PRESENT" })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Yoklama kaydedilemedi")
      setTaken(true)
      setMessage({ tone: "ok", text: data.message || "Yoklama kaydedildi" })
      onSaved?.()
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Yoklama kaydedilemedi" })
    } finally {
      setSaving(false)
    }
  }

  const markAll = (status: Status) =>
    setStatuses(Object.fromEntries(students.map((s) => [s.id, status])))

  return (
    <Dialog open={!!item} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeOnEscape className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl">
        {item && (
          <>
            <DialogHeader className="mb-0 shrink-0 space-y-3 border-b border-gray-100 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] pr-14 text-left sm:px-6 sm:pt-4">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${KIND_BADGE[item.kind]}`}>
                    {KIND_TEXT[item.kind]}
                  </span>
                  {itemGradeBadge(item) && (
                    <span className="inline-block rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-700">
                      {itemGradeBadge(item)}
                    </span>
                  )}
                </div>
                <DialogTitle className="mt-1.5 text-lg">{item.title}</DialogTitle>
                <DialogDescription className="text-sm">
                  {DAY_NAMES[item.dayOfWeek]} · {item.startTime}–{item.endTime}
                  {item.room ? ` · ${item.room}` : ""}
                </DialogDescription>
              </div>

              {canAttend && (
                <div role="tablist" className="flex gap-1 rounded-xl bg-gray-100 p-1">
                  {(
                    [
                      ["students", `Öğrenciler (${students.length})`],
                      ["attendance", "Yoklama al"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === id}
                      onClick={() => setTab(id)}
                      className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition touch-manipulation ${
                        activeTab === id ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </DialogHeader>

            {/* Tek kaydırma alanı: telefonda başlık ve kaydet düğmesi sabit, gerisi birlikte kayar */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {activeTab === "students" && (
                <div className="px-4 pt-3 sm:px-6">
                <div className="grid grid-cols-1 gap-3 rounded-xl bg-gray-50 p-3 sm:grid-cols-2">
                  {item.kind === "CLASS" && (
                    <InfoRow icon={GraduationCap} label="Sınıf">{item.class.name}</InfoRow>
                  )}
                  {item.kind === "STUDY_GROUP" && (
                    <>
                      <InfoRow icon={BookOpen} label="Konu">{item.topic || <span className="text-gray-400">Belirtilmemiş</span>}</InfoRow>
                      <InfoRow icon={GraduationCap} label="Sınıf düzeyi"><GradeLevels item={item} /></InfoRow>
                    </>
                  )}
                  {item.kind === "CLUB" && (
                    <>
                      <InfoRow icon={Users} label="Grup">{item.groupName || "Tüm kulüp"}</InfoRow>
                      <InfoRow icon={GraduationCap} label="Sınıf düzeyi"><GradeLevels item={item} /></InfoRow>
                    </>
                  )}
                  {item.kind === "DENEME" && (
                    <InfoRow icon={GraduationCap} label="Sınıf düzeyi">
                      {item.grade}. sınıf · {item.studentCount} öğrenci
                    </InfoRow>
                  )}
                  <InfoRow icon={DoorOpen} label={item.kind === "DENEME" ? "Sizin dersliğiniz" : "Derslik"}>
                    {item.room || <span className="text-gray-400">Atanmamış</span>}
                  </InfoRow>
                  <InfoRow icon={CalendarDays} label="Gün ve saat">
                    {DAY_NAMES[item.dayOfWeek]} {item.startTime}–{item.endTime}
                  </InfoRow>
                  {item.kind !== "DENEME" && (
                    <InfoRow icon={Users} label="Öğrenci sayısı">{item.students.length}</InfoRow>
                  )}
                  {item.kind === "DENEME" && (
                    <InfoRow icon={ShieldCheck} label="Diğer gözetmenler">
                      {item.otherProctors.length === 0 ? (
                        <span className="text-gray-400">Yok</span>
                      ) : (
                        item.otherProctors.map((p) => (
                          <span key={p.name} className="block">
                            {p.name}
                            {p.room ? <span className="text-gray-500"> · {p.room}</span> : null}
                          </span>
                        ))
                      )}
                    </InfoRow>
                  )}
                  {item.notes && (
                    <div className="sm:col-span-2">
                      <InfoRow icon={NotebookText} label="Notlar">
                        <span className="whitespace-pre-line">{item.notes}</span>
                      </InfoRow>
                    </div>
                  )}
                </div>
                </div>
              )}
            {item.kind === "DENEME" ? (
              <div className="px-4 py-6 text-sm text-gray-600 sm:px-6">
                Deneme sınavına {item.grade}. sınıf düzeyindeki tüm öğrenciler girer. Deneme için yoklama bu
                ekrandan alınmaz.
              </div>
            ) : (
              <>
                {activeTab === "attendance" && (
                  <div className="space-y-2 border-b border-gray-100 px-4 py-3 sm:px-6">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-xs font-medium text-gray-500">Tarih:</span>
                      {dates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDate(d)}
                          className={`min-h-8 rounded-full border px-3 py-1 text-xs font-medium touch-manipulation ${
                            d === activeDate
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                              : "border-gray-200 text-gray-600 hover:bg-gray-50"
                          }`}
                        >
                          {dateChipLabel(d)}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" className="touch-manipulation" onClick={() => markAll("PRESENT")}>
                        Tümü geldi
                      </Button>
                      <Button size="sm" variant="outline" className="touch-manipulation" onClick={() => markAll("ABSENT")}>
                        Tümü gelmedi
                      </Button>
                      <span className="w-full text-xs text-gray-600 sm:ml-auto sm:w-auto">
                        Geldi {counts.PRESENT} · Gelmedi {counts.ABSENT} · Geç {counts.LATE} · İzinli {counts.EXCUSED}
                      </span>
                    </div>
                    {taken && !loadingAtt && (
                      <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <CheckCircle className="h-3.5 w-3.5" />
                        Bu tarihte yoklama alınmış; değiştirip yeniden kaydedebilirsiniz.
                      </p>
                    )}
                    {!taken && !loadingAtt && isLateEntry(activeDate, item.endTime, Date.now()) && (
                      <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                        <Clock className="mt-px h-3.5 w-3.5 shrink-0" />
                        Ders saati geçti. Yoklamayı yine alabilirsiniz; geç girildiği yönetime görünür.
                      </p>
                    )}
                  </div>
                )}

                <div className="px-3 py-3 sm:px-6">
                  {students.length > 12 && (
                    <div className="relative mb-2">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Öğrenci ara"
                        className="h-9 w-full rounded-lg border border-gray-200 pl-9 pr-3 text-sm focus:border-indigo-400 focus:outline-none"
                      />
                    </div>
                  )}
                  {activeTab === "attendance" && loadingAtt ? (
                    <div className="flex justify-center gap-2 py-12 text-gray-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Yükleniyor…
                    </div>
                  ) : students.length === 0 ? (
                    <p className="py-12 text-center text-sm text-gray-500">Bu oturuma kayıtlı öğrenci yok.</p>
                  ) : (
                    <ol className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                      {shown.map((s) => {
                        const st = statuses[s.id] ?? "PRESENT"
                        return (
                          <li
                            key={s.id}
                            className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-gray-400">
                                {students.indexOf(s) + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-gray-900">
                                  {s.firstName} {s.lastName}
                                </p>
                                <p className="text-xs text-gray-500">{s.grade}</p>
                              </div>
                            </div>
                            {activeTab === "attendance" && (
                              <div className="grid grid-cols-4 gap-1 sm:flex">
                                {STATUS.map((o) => {
                                  const Icon = o.icon
                                  const on = st === o.id
                                  return (
                                    <button
                                      key={o.id}
                                      type="button"
                                      aria-pressed={on}
                                      onClick={() => setStatuses((prev) => ({ ...prev, [s.id]: o.id }))}
                                      className={`inline-flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-lg border px-1 text-xs font-medium touch-manipulation sm:px-2 ${
                                        on ? o.on : "border-gray-200 text-gray-500 hover:bg-gray-50"
                                      }`}
                                    >
                                      <Icon className="hidden h-3.5 w-3.5 shrink-0 min-[400px]:block" />
                                      {o.label}
                                    </button>
                                  )
                                })}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ol>
                  )}
                </div>
              </>
            )}
            </div>

            {item.kind !== "DENEME" && activeTab === "attendance" && (
                  <div className="shrink-0 border-t border-gray-100 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
                    {message && (
                      <p className={`mb-2 text-sm ${message.tone === "ok" ? "text-emerald-700" : "text-rose-600"}`}>
                        {message.text}
                      </p>
                    )}
                    <Button
                      className="h-11 w-full text-base"
                      onClick={() => void save()}
                      disabled={saving || loadingAtt || students.length === 0}
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : `Yoklamayı kaydet · ${dateChipLabel(activeDate)}`}
                    </Button>
                  </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
