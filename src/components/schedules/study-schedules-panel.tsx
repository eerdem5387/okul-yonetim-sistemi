"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Loader2, Plus } from "lucide-react"
import { DAY_NAMES, WEEKDAY_INDEXES, normalizeTime } from "@/lib/schedules/lesson-slots"
import { normalizeSlotKind } from "@/lib/schedules/day-templates"

type Teacher = {
  id: string
  firstName: string
  lastName: string
  subject?: string | null
}

type StudySession = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
  topic: string
  teacher: Teacher
  studyGroup?: { id: string; name: string } | null
}

type StudyGroupRow = {
  id: string
  name: string
  gradeLevels: number[]
  sessions: StudySession[]
  _count?: { students?: number }
  students?: unknown[]
}

type EtutSlot = {
  label: string
  startTime: string
  endTime: string
}

type GradeEtutExamRow = {
  id: string
  grade: number
  dayOfWeek: number
  startTime: string
  endTime: string
  title: string
}

/** Etüt şablonu dışındaki saatlerin satır adı */
const OTHER_TIME = "Diğer saat"

type Props = {
  refreshKey?: number
  onSelectSession?: (sessionId: string) => void
  onAddAt?: (slot: { dayOfWeek: number; startTime: string; endTime: string }) => void
}

export function StudySchedulesPanel({ refreshKey = 0, onSelectSession, onAddAt }: Props) {
  const [groups, setGroups] = useState<StudyGroupRow[]>([])
  const [etutSlots, setEtutSlots] = useState<EtutSlot[]>([])
  const [gradeEtutExams, setGradeEtutExams] = useState<GradeEtutExamRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    setError("")
    try {
      const [groupsRes, templatesRes, denemeRes] = await Promise.all([
        fetch("/api/study-groups", { cache: "no-store" }),
        fetch("/api/schedules/day-templates?band=all", { cache: "no-store" }),
        fetch("/api/schedules/grade-etut-exams", { cache: "no-store" }),
      ])
      if (!groupsRes.ok) throw new Error("ÖÇG grupları alınamadı")
      const gData = await groupsRes.json()
      setGroups(Array.isArray(gData.groups) ? gData.groups : [])

      if (templatesRes.ok) {
        const tmpl = await templatesRes.json()
        const templates = Array.isArray(tmpl.templates) ? tmpl.templates : []
        const seen = new Set<string>()
        const slots: EtutSlot[] = []
        for (const t of templates) {
          for (const s of Array.isArray(t.slots) ? t.slots : []) {
            if (normalizeSlotKind(s.kind, s.label) !== "ETUT") continue
            const start = normalizeTime(s.startTime)
            const end = normalizeTime(s.endTime)
            const key = `${start}|${end}`
            if (seen.has(key)) continue
            seen.add(key)
            slots.push({ label: s.label, startTime: start, endTime: end })
          }
        }
        setEtutSlots(slots)
      }

      if (denemeRes.ok) {
        const d = await denemeRes.json()
        setGradeEtutExams(Array.isArray(d.exams) ? d.exams : [])
      } else {
        setGradeEtutExams([])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yüklenemedi")
      setGroups([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  const allSessions = useMemo(() => {
    const out: Array<StudySession & { groupName: string; gradeLevels: number[] }> = []
    for (const g of groups) {
      for (const s of g.sessions ?? []) {
        out.push({
          ...s,
          groupName: g.name,
          gradeLevels: g.gradeLevels ?? [],
          studyGroup: { id: g.id, name: g.name },
        })
      }
    }
    return out
  }, [groups])

  const cellEntries = useCallback(
    (day: number, start: string, end: string) =>
      allSessions.filter(
        (s) =>
          s.dayOfWeek === day &&
          normalizeTime(s.startTime) === normalizeTime(start) &&
          normalizeTime(s.endTime) === normalizeTime(end)
      ),
    [allSessions]
  )

  /** Etüt şablonunda olmayan saatlerdeki atamalar da kaybolmadan ayrı satırda görünsün */
  const rowSlots = useMemo(() => {
    const keys = new Set(etutSlots.map((s) => `${normalizeTime(s.startTime)}|${normalizeTime(s.endTime)}`))
    const extra: Array<Pick<EtutSlot, "label" | "startTime" | "endTime">> = []
    for (const s of allSessions) {
      const startTime = normalizeTime(s.startTime)
      const endTime = normalizeTime(s.endTime)
      const key = `${startTime}|${endTime}`
      if (keys.has(key)) continue
      keys.add(key)
      extra.push({ label: OTHER_TIME, startTime, endTime })
    }
    return [...etutSlots, ...extra].sort((a, b) => a.startTime.localeCompare(b.startTime))
  }, [etutSlots, allSessions])

  if (loading) {
    return (
      <div className="flex justify-center py-16 text-gray-500 gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        Yükleniyor...
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500">Düzenlemek için atamaya, yeni program eklemek için hücredeki + işaretine tıklayın.</p>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {rowSlots.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-900">
          Henüz etüt saati yok. <strong>Ders saatleri</strong> içinde türü <strong>Etüt</strong> olan
          satırlar ekleyin.
        </div>
      ) : allSessions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/60 p-6 text-center text-sm text-gray-500">
          Henüz ÖÇG etüt ataması yok. Grup kartından <strong>Program ata</strong> ile ekleyin.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full table-fixed border-collapse min-w-[720px]">
            <thead>
              <tr className="bg-gray-50">
                <th className="border-b border-r border-gray-200 p-2 text-xs font-semibold text-gray-700 w-28">
                  Etüt
                </th>
                {WEEKDAY_INDEXES.map((day) => (
                  <th
                    key={day}
                    className="border-b border-gray-200 p-2 text-xs font-semibold text-gray-700"
                  >
                    {DAY_NAMES[day]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rowSlots.map((slot) => (
                <tr key={`${slot.startTime}-${slot.endTime}`}>
                  <td className="border-b border-r border-gray-200 p-2 text-xs font-medium bg-violet-50 text-violet-900">
                    <div>{slot.label}</div>
                    <div className="text-[10px] opacity-70 font-normal">
                      {slot.startTime}–{slot.endTime}
                    </div>
                  </td>
                  {WEEKDAY_INDEXES.map((day) => {
                    const entries = cellEntries(day, slot.startTime, slot.endTime)
                    const denemeGrades = [
                      ...new Set(
                        gradeEtutExams
                          .filter(
                            (e) =>
                              e.dayOfWeek === day &&
                              normalizeTime(e.startTime) === normalizeTime(slot.startTime) &&
                              normalizeTime(e.endTime) === normalizeTime(slot.endTime)
                          )
                          .map((e) => e.grade)
                      ),
                    ].sort((a, b) => a - b)
                    return (
                      <td
                        key={`${day}-${slot.startTime}`}
                        className="border-b border-gray-100 p-1.5 align-top min-h-[4rem]"
                      >
                        {denemeGrades.length > 0 && (
                          <div className="mb-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-1">
                            <p className="text-[10px] font-semibold text-rose-900 leading-tight">
                              Deneme · {denemeGrades.map((g) => `${g}.`).join(" ")} sınıf
                            </p>
                          </div>
                        )}
                        {entries.length === 0 ? null : (
                          <div className="space-y-1">
                            {entries.map((row) => (
                              <button
                                key={row.id}
                                type="button"
                                onClick={() => onSelectSession?.(row.id)}
                                className="w-full rounded-md border border-violet-200 bg-violet-50 px-1.5 py-1 text-left hover:bg-violet-100"
                                title={`${row.topic}${row.room ? ` · ${row.room}` : ""}`}
                              >
                                <p className="text-xs font-semibold text-gray-900 leading-tight truncate">
                                  {row.groupName}
                                </p>
                                <p className="text-[11px] text-violet-800 truncate">
                                  {row.teacher.firstName} {row.teacher.lastName}
                                </p>
                                {row.topic && (
                                  <p className="text-[10px] text-gray-500 truncate">{row.topic}</p>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                        {onAddAt && slot.label !== OTHER_TIME && (
                          <button
                            type="button"
                            data-print-hide
                            aria-label={`${DAY_NAMES[day]} ${slot.startTime} için program ekle`}
                            className={`mt-1 flex w-full items-center justify-center rounded-md border border-dashed border-gray-200 text-gray-400 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 ${
                              entries.length === 0 ? "h-12" : "h-7"
                            }`}
                            onClick={() =>
                              onAddAt({ dayOfWeek: day, startTime: slot.startTime, endTime: slot.endTime })
                            }
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-gray-500">
        Toplam {allSessions.length} etüt ataması · {groups.length} grup
      </p>
    </div>
  )
}
