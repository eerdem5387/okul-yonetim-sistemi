"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { BookOpen, Calendar, CheckCircle, ChevronRight, Clock, Loader2, School, Users } from "lucide-react"
import { TeacherScheduleGrid, type TeacherScheduleItem } from "@/components/schedules/teacher-schedule-grid"
import {
  TeacherSessionDialog,
  KIND_TEXT,
  itemGradeBadge,
  itemSubtitle,
  localDateString,
  type MyScheduleItem,
} from "@/components/teacher/teacher-session-dialog"
import { getAuthHeaders } from "@/components/hr/hr-utils"
import {
  DEFAULT_LESSON_SLOTS,
  DEFAULT_SATURDAY_SLOTS,
  type LessonSlot,
} from "@/lib/schedules/lesson-slots"
import type { SlotKind } from "@/lib/schedules/day-templates"

type SlotRow = LessonSlot & { kind?: SlotKind; band?: "ortaokul" | "lise" }
type Tab = "lessons" | "etuts"

const GRID_KIND = { CLASS: "class", STUDY_GROUP: "study", CLUB: "club", DENEME: "deneme" } as const
const TAB_KEY = "ders-programim-tab"

const keyOf = (item: MyScheduleItem) => `${item.kind}:${item.id}`
const minutes = (t: string) => {
  const [h, m] = t.split(":").map((x) => parseInt(x, 10) || 0)
  return h * 60 + m
}
const todayIndex = () => {
  const d = new Date().getDay()
  return d === 0 ? 7 : d
}

function toGridItem(item: MyScheduleItem): TeacherScheduleItem {
  const count = item.kind === "DENEME" ? item.studentCount : item.students.length
  return {
    id: keyOf(item),
    subjectName: item.title,
    className: itemSubtitle(item),
    dayOfWeek: item.dayOfWeek,
    startTime: item.startTime,
    endTime: item.endTime,
    room: item.room,
    kind: GRID_KIND[item.kind],
    extra: item.kind === "DENEME" ? `Gözetmen · ${count} öğrenci` : `${count} öğrenci`,
    badge: itemGradeBadge(item) ?? undefined,
  }
}

export default function TeacherSchedulePage() {
  const [teacherId, setTeacherId] = useState("")
  const [lessons, setLessons] = useState<MyScheduleItem[]>([])
  const [etuts, setEtuts] = useState<MyScheduleItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [weekdaySlots, setWeekdaySlots] = useState<SlotRow[]>(DEFAULT_LESSON_SLOTS)
  const [saturdaySlots, setSaturdaySlots] = useState<SlotRow[]>(DEFAULT_SATURDAY_SLOTS)
  const [tab, setTab] = useState<Tab>(() =>
    typeof window !== "undefined" && localStorage.getItem(TAB_KEY) === "etuts" ? "etuts" : "lessons"
  )
  const [takenToday, setTakenToday] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<{ item: MyScheduleItem; tab: "students" | "attendance" } | null>(null)
  const [clock, setClock] = useState(() => new Date())

  useEffect(() => {
    localStorage.setItem(TAB_KEY, tab)
  }, [tab])

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const loadTemplates = useCallback(async () => {
    try {
      const res = await fetch("/api/schedules/day-templates?band=all&scope=both", { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      const templates = Array.isArray(data.templates) ? data.templates : []
      const weekdayMap = new Map<string, SlotRow>()
      const saturdayMap = new Map<string, SlotRow>()
      for (const t of templates) {
        const rows = Array.isArray(t.slots) ? t.slots : []
        const band = t.band === "lise" ? ("lise" as const) : ("ortaokul" as const)
        const target = t.scope === "saturday" ? saturdayMap : weekdayMap
        for (const s of rows) {
          if ((s.kind ?? "LESSON") === "BREAK") continue
          if (!target.has(s.startTime)) target.set(s.startTime, { ...s, band })
        }
      }
      const sort = (m: Map<string, SlotRow>) => [...m.values()].sort((a, b) => a.startTime.localeCompare(b.startTime))
      if (weekdayMap.size > 0) setWeekdaySlots(sort(weekdayMap))
      if (saturdayMap.size > 0) setSaturdaySlots(sort(saturdayMap))
    } catch {
      /* varsayılan saatler kalır */
    }
  }, [])

  const loadTodayStatus = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/attendance/sessions?date=${localDateString()}&teacherId=${id}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      })
      if (!res.ok) return
      const data = await res.json()
      const set = new Set<string>()
      for (const s of Array.isArray(data.sessions) ? data.sessions : []) {
        if (s.hasAttendance) set.add(`${s.kind}:${s.id}`)
      }
      setTakenToday(set)
    } catch {
      /* durum rozeti gösterilmez */
    }
  }, [])

  const loadSchedule = useCallback(async (id: string) => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch(`/api/teacher/my-schedule?teacherId=${id}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Program alınamadı")
      setLessons(Array.isArray(data.lessons) ? data.lessons : [])
      setEtuts(Array.isArray(data.etuts) ? data.etuts : [])
    } catch (e) {
      setError(e instanceof Error ? e.message : "Program alınamadı")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTemplates()
    const id = localStorage.getItem("staff_id") || ""
    setTeacherId(id)
    if (!id) {
      setLoading(false)
      return
    }
    void loadSchedule(id)
    void loadTodayStatus(id)
  }, [loadTemplates, loadSchedule, loadTodayStatus])

  const byKey = useMemo(() => new Map([...lessons, ...etuts].map((i) => [keyOf(i), i])), [lessons, etuts])
  const lessonGrid = useMemo(() => lessons.map(toGridItem), [lessons])
  const etutGrid = useMemo(() => etuts.map(toGridItem), [etuts])

  const today = useMemo(() => {
    const day = todayIndex()
    return [...lessons, ...etuts]
      .filter((i) => i.dayOfWeek === day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
  }, [lessons, etuts])

  const stats = useMemo(() => {
    const studentIds = new Set<string>()
    for (const i of [...lessons, ...etuts]) if (i.kind !== "DENEME") for (const s of i.students) studentIds.add(s.id)
    return {
      lessonHours: lessons.length,
      classes: new Set(lessons.map((l) => (l.kind === "CLASS" ? l.class.id : ""))).size,
      etuts: etuts.length,
      students: studentIds.size,
    }
  }, [lessons, etuts])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    )
  }

  const nowMin = clock.getHours() * 60 + clock.getMinutes()

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto space-y-4 p-4 sm:space-y-5 sm:p-6">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-bold text-gray-900 sm:text-3xl">
            <Calendar className="h-7 w-7 text-blue-600" />
            Ders Programım
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Ayrıntıları ve öğrenci listesini görmek ya da yoklama almak için programdaki bir derse dokunun.
          </p>
        </div>

        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(
            [
              ["Haftalık ders saati", stats.lessonHours, Clock, "text-blue-600"],
              ["Sınıf", stats.classes, School, "text-emerald-600"],
              ["Haftalık etüt", stats.etuts, BookOpen, "text-amber-600"],
              ["Öğrenci", stats.students, Users, "text-violet-600"],
            ] as const
          ).map(([label, value, Icon, color]) => (
            <div key={label} className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3">
              <div>
                <p className="text-xs text-gray-500">{label}</p>
                <p className={`text-xl font-bold ${color}`}>{value}</p>
              </div>
              <Icon className={`h-7 w-7 opacity-70 ${color}`} />
            </div>
          ))}
        </div>

        <section className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-4">
          <h2 className="text-sm font-semibold text-gray-900">
            Bugün ·{" "}
            {clock.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })}
          </h2>
          {today.length === 0 ? (
            <p className="mt-2 text-sm text-gray-600">Bugün size atanmış ders veya etüt yok.</p>
          ) : (
            <ul className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {today.map((item) => {
                const current = nowMin >= minutes(item.startTime) && nowMin < minutes(item.endTime)
                const past = nowMin >= minutes(item.endTime)
                const taken = takenToday.has(keyOf(item))
                return (
                  <li
                    key={keyOf(item)}
                    className={`flex items-center gap-3 rounded-xl border bg-white px-3 py-2.5 ${
                      current ? "border-emerald-300 ring-2 ring-emerald-200" : "border-gray-200"
                    } ${past && !current ? "opacity-80" : ""}`}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => setOpen({ item, tab: "students" })}
                    >
                      <p className="flex items-center gap-1.5 text-xs text-gray-500">
                        <span className="font-semibold tabular-nums text-gray-800">
                          {item.startTime}–{item.endTime}
                        </span>
                        · {KIND_TEXT[item.kind]}
                        {current && (
                          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                            Şimdi
                          </span>
                        )}
                      </p>
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                        <span className="truncate">{item.title}</span>
                        {itemGradeBadge(item) && (
                          <span className="shrink-0 rounded bg-gray-100 px-1.5 py-px text-[10px] font-semibold text-gray-700">
                            {itemGradeBadge(item)}
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-gray-600">
                        {[itemSubtitle(item), item.room].filter(Boolean).join(" · ")}
                      </p>
                    </button>
                    {item.kind === "DENEME" ? null : taken ? (
                      <button
                        type="button"
                        onClick={() => setOpen({ item, tab: "attendance" })}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-800"
                        title="Yoklamayı düzenle"
                      >
                        <CheckCircle className="h-3.5 w-3.5" />
                        Alındı
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setOpen({ item, tab: "attendance" })}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold ${
                          current || past
                            ? "bg-blue-600 text-white hover:bg-blue-700"
                            : "border border-blue-200 bg-white text-blue-700 hover:bg-blue-50"
                        }`}
                      >
                        Yoklama al
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-3 sm:p-4">
          <div role="tablist" aria-label="Program türü" className="mb-3 inline-flex rounded-xl bg-gray-100 p-1">
            {(
              [
                ["lessons", "Haftalık ders programı", lessons.length],
                ["etuts", "Etüt programı", etuts.length],
              ] as const
            ).map(([id, label, n]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition sm:px-4 ${
                  tab === id ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {label}
                <span className="ml-1.5 rounded-full bg-gray-200/80 px-1.5 text-[11px] text-gray-700">{n}</span>
              </button>
            ))}
          </div>

          {tab === "lessons" ? (
            lessons.length === 0 ? (
              <p className="py-10 text-center text-sm text-gray-500">Size atanmış ders yok.</p>
            ) : (
              <TeacherScheduleGrid
                items={lessonGrid}
                weekdaySlots={weekdaySlots}
                saturdaySlots={saturdaySlots}
                periods="lesson"
                onSelectItem={(g) => {
                  const item = byKey.get(g.id)
                  if (item) setOpen({ item, tab: "students" })
                }}
              />
            )
          ) : etuts.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-500">Size atanmış etüt (ÖÇG, kulüp, deneme) yok.</p>
          ) : (
            <TeacherScheduleGrid
              items={etutGrid}
              weekdaySlots={weekdaySlots}
              saturdaySlots={saturdaySlots}
              periods="etut"
              onSelectItem={(g) => {
                const item = byKey.get(g.id)
                if (item) setOpen({ item, tab: "students" })
              }}
            />
          )}
        </section>
      </div>

      {open && (
        <TeacherSessionDialog
          key={`${keyOf(open.item)}|${open.tab}`}
          item={open.item}
          teacherId={teacherId}
          initialTab={open.tab}
          onClose={() => setOpen(null)}
          onSaved={() => void loadTodayStatus(teacherId)}
        />
      )}
    </div>
  )
}
