"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { EmptyState, KIND_UI, KindLegend, LoadingState, normalizeSearch } from "@/components/schedules/schedule-ui"
import { ClubScheduleRosterDialog } from "@/components/schedules/club-schedule-roster-dialog"
import {
  DAY_NAMES,
  WEEKDAY_INDEXES,
  normalizeTime,
} from "@/lib/schedules/lesson-slots"
import { normalizeSlotKind } from "@/lib/schedules/day-templates"

type KindFilter = "all" | "club" | "study"

type Instructor = {
  id: string
  firstName: string
  lastName: string
  subject?: string | null
}

type ClubScheduleRow = {
  id: string
  clubId: string
  clubGroupId?: string | null
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
  instructorId?: string | null
  instructor?: Instructor | null
  club: {
    id: string
    name: string
    instructor: Instructor | null
    _count: { selections: number }
  }
  clubGroup?: {
    id: string
    name: string
    _count: { students: number }
  } | null
  exclusions?: Array<{ studentId: string }>
}

type StudySessionCell = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
  topic: string
  groupId: string
  groupName: string
  teacherId: string
  teacherLabel: string
}

type GradeEtutExamRow = {
  id: string
  grade: number
  dayOfWeek: number
  startTime: string
  endTime: string
  title: string
}

type TeacherCol = {
  id: string
  name: string
}

type CellItem =
  | {
      kind: "club"
      key: string
      scheduleId: string
      label: string
      timeLabel: string
      countLabel: string
      room: string | null
    }
  | {
      kind: "study"
      key: string
      label: string
      timeLabel: string
      topic: string
      room: string | null
    }

function teacherName(t: Instructor | null | undefined): string {
  if (!t) return ""
  return `${t.firstName} ${t.lastName}`.trim()
}

function resolveClubInstructor(s: ClubScheduleRow): Instructor | null {
  return s.instructor ?? s.club.instructor ?? null
}

function clubCellLabel(s: ClubScheduleRow): string {
  const clubName = s.club.name.trim() || "Kulüp"
  const groupName = s.clubGroup?.name?.trim()
  if (groupName && groupName !== clubName) return `${clubName} (${groupName})`
  return clubName
}

/** Öğretmeni atanmamış kulüp etütleri de tabloda görünsün */
const NO_TEACHER = "__none__"

export function ClubStudyWideScheduleBoard({
  kindFilter = "all",
  search = "",
  day = "all",
  zoom = 1,
  onSelectSession,
}: {
  kindFilter?: KindFilter
  search?: string
  day?: number | "all"
  zoom?: number
  onSelectSession?: (sessionId: string) => void
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [clubSchedules, setClubSchedules] = useState<ClubScheduleRow[]>([])
  const [studySessions, setStudySessions] = useState<StudySessionCell[]>([])
  const [gradeEtutExams, setGradeEtutExams] = useState<GradeEtutExamRow[]>([])
  const [rosterId, setRosterId] = useState<string | null>(null)
  const [hasEtutSlots, setHasEtutSlots] = useState(true)

  const load = useCallback(async () => {
    setError("")
    try {
      const [clubsRes, studyRes, templatesRes, denemeRes] = await Promise.all([
        fetch("/api/schedules/clubs", { cache: "no-store" }),
        fetch("/api/study-groups", { cache: "no-store" }),
        fetch("/api/schedules/day-templates?band=all", { cache: "no-store" }),
        fetch("/api/schedules/grade-etut-exams", { cache: "no-store" }),
      ])

      if (!clubsRes.ok) throw new Error("Kulüp programları alınamadı")
      if (!studyRes.ok) throw new Error("ÖÇG grupları alınamadı")

      const clubData = await clubsRes.json()
      const studyData = await studyRes.json()

      setClubSchedules(Array.isArray(clubData.schedules) ? clubData.schedules : [])

      const groups = Array.isArray(studyData.groups) ? studyData.groups : []
      const sessions: StudySessionCell[] = []
      for (const g of groups) {
        const list = Array.isArray(g.sessions) ? g.sessions : []
        for (const s of list) {
          const tid = String(s.teacher?.id ?? s.teacherId ?? "").trim()
          if (!tid) continue
          sessions.push({
            id: s.id,
            dayOfWeek: s.dayOfWeek,
            startTime: normalizeTime(s.startTime),
            endTime: normalizeTime(s.endTime),
            room: s.room ?? null,
            topic: s.topic || "",
            groupId: g.id,
            groupName: g.name,
            teacherId: tid,
            teacherLabel: teacherName(s.teacher),
          })
        }
      }
      setStudySessions(sessions)

      let etutFound = Array.isArray(clubData.etutSlots) && clubData.etutSlots.length > 0
      if (!etutFound && templatesRes.ok) {
        const tmpl = await templatesRes.json()
        for (const t of Array.isArray(tmpl.templates) ? tmpl.templates : []) {
          for (const s of Array.isArray(t.slots) ? t.slots : []) {
            if (normalizeSlotKind(s.kind, s.label) === "ETUT") {
              etutFound = true
              break
            }
          }
          if (etutFound) break
        }
      }
      setHasEtutSlots(etutFound)

      if (denemeRes.ok) {
        const d = await denemeRes.json()
        setGradeEtutExams(Array.isArray(d.exams) ? d.exams : [])
      } else {
        setGradeEtutExams([])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yüklenemedi")
      setClubSchedules([])
      setStudySessions([])
      setGradeEtutExams([])
      setHasEtutSlots(false)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const teacherColumns = useMemo(() => {
    const map = new Map<string, TeacherCol>()

    if (kindFilter === "all" || kindFilter === "club") {
      for (const s of clubSchedules) {
        if (!WEEKDAY_INDEXES.includes(s.dayOfWeek as (typeof WEEKDAY_INDEXES)[number])) continue
        const staff = resolveClubInstructor(s)
        if (!staff?.id) continue
        if (!map.has(staff.id)) {
          map.set(staff.id, { id: staff.id, name: teacherName(staff) })
        }
      }
    }

    if (kindFilter === "all" || kindFilter === "study") {
      for (const s of studySessions) {
        if (!WEEKDAY_INDEXES.includes(s.dayOfWeek as (typeof WEEKDAY_INDEXES)[number])) continue
        if (!s.teacherId) continue
        if (!map.has(s.teacherId)) {
          map.set(s.teacherId, {
            id: s.teacherId,
            name: s.teacherLabel || "Öğretmen",
          })
        }
      }
    }

    const cols = [...map.values()].sort((a, b) =>
      a.name.localeCompare(b.name, "tr", { sensitivity: "base" }),
    )
    const missing =
      kindFilter !== "study" && clubSchedules.some((s) => !resolveClubInstructor(s)?.id)
    return missing ? [{ id: NO_TEACHER, name: "Öğretmen atanmamış" }, ...cols] : cols
  }, [clubSchedules, studySessions, kindFilter])

  const cellMap = useMemo(() => {
    const map = new Map<string, CellItem[]>()

    const push = (teacherId: string, day: number, item: CellItem) => {
      const key = `${teacherId}|${day}`
      const list = map.get(key) ?? []
      if (!list.some((x) => x.key === item.key)) list.push(item)
      map.set(key, list)
    }

    if (kindFilter === "all" || kindFilter === "club") {
      for (const s of clubSchedules) {
        if (!WEEKDAY_INDEXES.includes(s.dayOfWeek as (typeof WEEKDAY_INDEXES)[number])) continue
        const staff = resolveClubInstructor(s)
        const start = normalizeTime(s.startTime)
        const end = normalizeTime(s.endTime)
        const total = s.clubGroup
          ? s.clubGroup._count.students
          : s.club._count.selections
        const muaf = s.exclusions?.length ?? 0
        push(staff?.id ?? NO_TEACHER, s.dayOfWeek, {
          kind: "club",
          key: `club:${s.id}`,
          scheduleId: s.id,
          label: clubCellLabel(s),
          timeLabel: `${start}–${end}`,
          countLabel: `${Math.max(0, total - muaf)} öğr.`,
          room: s.room,
        })
      }
    }

    if (kindFilter === "all" || kindFilter === "study") {
      for (const s of studySessions) {
        if (!WEEKDAY_INDEXES.includes(s.dayOfWeek as (typeof WEEKDAY_INDEXES)[number])) continue
        if (!s.teacherId) continue
        push(s.teacherId, s.dayOfWeek, {
          kind: "study",
          key: `study:${s.id}`,
          label: s.groupName,
          timeLabel: `${s.startTime}–${s.endTime}`,
          topic: s.topic,
          room: s.room,
        })
      }
    }

    for (const [, list] of map) {
      list.sort((a, b) => a.timeLabel.localeCompare(b.timeLabel, "tr"))
    }
    return map
  }, [clubSchedules, studySessions, kindFilter])

  const denemeByDay = useMemo(() => {
    const map = new Map<number, number[]>()
    for (const e of gradeEtutExams) {
      const list = map.get(e.dayOfWeek) ?? []
      if (!list.includes(e.grade)) list.push(e.grade)
      map.set(e.dayOfWeek, list)
    }
    for (const [, grades] of map) grades.sort((a, b) => a - b)
    return map
  }, [gradeEtutExams])

  const days = WEEKDAY_INDEXES.filter((d) => day === "all" || d === day)
  const query = normalizeSearch(search)
  const rows = teacherColumns
    .map((col) => {
      const nameMatch = !query || col.name.toLocaleLowerCase("tr-TR").includes(query)
      const cells = days.map((d) =>
        (cellMap.get(`${col.id}|${d}`) ?? []).filter(
          (item) =>
            nameMatch ||
            `${item.label} ${item.room ?? ""} ${item.kind === "study" ? item.topic : ""}`
              .toLocaleLowerCase("tr-TR")
              .includes(query)
        )
      )
      return { ...col, cells, count: cells.reduce((n, c) => n + c.length, 0) }
    })
    .filter((r) => r.count > 0)

  const shown = rows.flatMap((r) => r.cells.flat())

  if (loading) return <LoadingState label="ÖÇG ve kulüp programı yükleniyor…" />
  if (error) return <p className="py-16 text-center text-rose-600">{error}</p>

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-3 px-0.5 text-[11px] text-gray-600">
        <span className="font-semibold text-gray-900">{rows.length} öğretmen</span>
        <span>
          {shown.filter((i) => i.kind === "club").length} kulüp +{" "}
          {shown.filter((i) => i.kind === "study").length} ÖÇG etüdü
        </span>
        <KindLegend kinds={["club", "study", "deneme"]} />
        <span className="text-gray-500">Kulüp: öğrenci listesi · ÖÇG: atamayı düzenle</span>
      </div>

      {!hasEtutSlots && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Henüz etüt saati yok. <strong>Ders saatleri</strong> içinde türü <strong>Etüt</strong> olan
          satırlar ekleyin.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState title="Gösterilecek etüt yok" hint="Arama, gün veya tür filtresini değiştirin." />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-300 bg-white shadow-sm">
          <table className="w-full border-collapse text-left" style={{ zoom }}>
            <thead className="sticky top-0 z-20">
              <tr className="bg-slate-900 text-white">
                <th className="sticky left-0 z-30 w-[9rem] min-w-[9rem] bg-slate-950 px-3 py-2 text-xs font-semibold sm:w-[12rem] sm:min-w-[12rem]">
                  Öğretmen
                </th>
                {days.map((d) => {
                  const grades = denemeByDay.get(d) ?? []
                  return (
                    <th key={d} className="min-w-[11rem] border-l border-slate-700 px-2 py-2 text-center text-xs font-bold">
                      {DAY_NAMES[d]}
                      {grades.length > 0 && (
                        <span className="ml-1.5 rounded bg-sky-200 px-1.5 py-0.5 text-[10px] font-semibold text-sky-950">
                          Deneme {grades.map((g) => `${g}.`).join(" ")}
                        </span>
                      )}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th
                    className={`sticky left-0 z-10 border border-slate-200 px-3 py-2 align-top ${
                      row.id === NO_TEACHER ? "bg-amber-100 text-amber-950" : "bg-slate-50 text-slate-900"
                    }`}
                  >
                    <span className="block text-[13px] font-semibold leading-snug">{row.name}</span>
                    <span className="block text-[11px] font-normal text-slate-600">{row.count} etüt</span>
                  </th>
                  {row.cells.map((items, i) => (
                    <td key={days[i]} className="border border-slate-200 p-1 align-top">
                      <div className="flex flex-col gap-1">
                        {items.map((item) => (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() =>
                              item.kind === "club"
                                ? setRosterId(item.scheduleId)
                                : onSelectSession?.(item.key.replace(/^study:/, ""))
                            }
                            className={`w-full rounded-md px-2 py-1 text-left transition ${KIND_UI[item.kind].cell} ${KIND_UI[item.kind].hover}`}
                          >
                            <p className="text-xs font-semibold leading-snug">{item.label}</p>
                            <p className="text-[11px] leading-snug opacity-90">
                              {[
                                item.timeLabel,
                                item.kind === "club" ? item.countLabel : item.topic,
                                item.room,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </button>
                        ))}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ClubScheduleRosterDialog
        open={!!rosterId}
        clubScheduleId={rosterId}
        onOpenChange={(o) => {
          if (!o) setRosterId(null)
        }}
        onChanged={() => {
          void load()
        }}
      />
    </div>
  )
}
