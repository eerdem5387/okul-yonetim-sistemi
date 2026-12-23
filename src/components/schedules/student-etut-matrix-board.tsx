"use client"
import { notify } from "@/lib/notify"
import { isoDateTR } from "@/lib/dates"

import { useCallback, useEffect, useMemo, useState } from "react"
import { CalendarDays, Download, Loader2, UserX, X } from "lucide-react"
import { FilterChip, Segmented, normalizeSearch } from "@/components/schedules/schedule-ui"
import { StudentWeeklyEtutDialog } from "@/components/schedules/student-weekly-etut-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { clubMatchesStudentGrade } from "@/lib/club-grade-levels"
import { hasTimeConflict } from "@/lib/schedules/time-conflict"
import {
  groupCellItems,
  itemMeta,
  shortLabel,
  type MatrixDayItem,
} from "@/lib/schedules/student-matrix-cells"

type KindFilter = "all" | "club" | "study"

type DayItem = MatrixDayItem

type FreeSlot = {
  label: string
  startTime: string
  endTime: string
}

type StudentRow = {
  id: string
  firstName: string
  lastName: string
  grade: string
  gradeLevel: number
  hasConflict: boolean
  hasEmptyDay: boolean
  days: Record<
    string,
    {
      items: DayItem[]
      hasConflict: boolean
      freeSlots: FreeSlot[]
    }
  >
}

type ClubOption = {
  id: string
  name: string
  clubId: string
  clubName: string
  gradeLevels: number[]
  teacherName: string | null
  memberCount: number
  schedules: Array<{
    dayOfWeek: number
    dayLabel: string
    startTime: string
    endTime: string
  }>
}

type StudyOption = {
  id: string
  name: string
  gradeLevels: number[]
  memberCount: number
  sessions: Array<{
    dayOfWeek: number
    dayLabel: string
    startTime: string
    endTime: string
    topic: string
  }>
}

type AssignTarget = {
  student: StudentRow
  dayOfWeek: number
  dayLabel: string
  freeSlots: FreeSlot[]
}

type ConflictTarget = {
  student: StudentRow
  dayOfWeek: number
  dayLabel: string
  items: DayItem[]
}

export function StudentEtutMatrixBoard({
  kindFilter = "all",
  bandHint = "all",
  refreshKey = 0,
  search = "",
  day = "all",
  zoom = 1,
}: {
  kindFilter?: KindFilter
  /** Üstteki fullscreen bandına hizala: all | ortaokul | lise */
  bandHint?: "all" | "ortaokul" | "lise"
  refreshKey?: number
  search?: string
  day?: number | "all"
  zoom?: number
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [grades, setGrades] = useState<number[]>([])
  const [weekdays, setWeekdays] = useState<Array<{ dayOfWeek: number; label: string }>>([])
  const [byGrade, setByGrade] = useState<Record<string, StudentRow[]>>({})
  const [clubOptions, setClubOptions] = useState<ClubOption[]>([])
  const [studyOptions, setStudyOptions] = useState<StudyOption[]>([])
  const [activeGrade, setActiveGrade] = useState<number | "all">("all")
  const [problem, setProblem] = useState<"all" | "conflict" | "empty">("all")
  const [assignTarget, setAssignTarget] = useState<AssignTarget | null>(null)
  const [conflictTarget, setConflictTarget] = useState<ConflictTarget | null>(null)
  const [busy, setBusy] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [weeklyOpen, setWeeklyOpen] = useState(false)

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true)
      setError("")
    }
    try {
      const band =
        activeGrade !== "all"
          ? "all"
          : bandHint === "ortaokul" || bandHint === "lise"
            ? bandHint
            : "all"
      const qs =
        activeGrade !== "all"
          ? `grade=${activeGrade}`
          : `band=${band}`
      const res = await fetch(`/api/schedules/student-etut-matrix?${qs}`, {
        cache: "no-store",
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Matris yüklenemedi")

      setGrades(Array.isArray(data.grades) ? data.grades : [])
      setWeekdays(Array.isArray(data.weekdays) ? data.weekdays : [])
      setByGrade(data.byGrade && typeof data.byGrade === "object" ? data.byGrade : {})
      setClubOptions(Array.isArray(data.assignOptions?.clubGroups) ? data.assignOptions.clubGroups : [])
      setStudyOptions(
        Array.isArray(data.assignOptions?.studyGroups) ? data.assignOptions.studyGroups : []
      )
    } catch (e) {
      if (!opts?.silent) {
        setError(e instanceof Error ? e.message : "Yüklenemedi")
        setByGrade({})
        setGrades([])
      }
    } finally {
      if (!opts?.silent) setLoading(false)
    }
  }, [activeGrade, bandHint])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  const visibleGrades = useMemo(() => {
    if (activeGrade !== "all") return [activeGrade]
    return grades
  }, [activeGrade, grades])

  const filterStudent = useCallback(
    (s: StudentRow) => {
      if (problem === "conflict" && !s.hasConflict) return false
      if (problem === "empty" && !s.hasEmptyDay) return false
      const q = normalizeSearch(search)
      return !q || `${s.firstName} ${s.lastName}`.toLocaleLowerCase("tr-TR").includes(q)
    },
    [problem, search]
  )

  const filterItems = useCallback(
    (items: DayItem[]) => {
      // Sınıf denemesi her görünümde kalsın (boş gün yanlışını önler)
      if (kindFilter === "club") {
        return items.filter((i) => i.kind === "CLUB" || i.kind === "GRADE_EXAM")
      }
      if (kindFilter === "study") {
        return items.filter((i) => i.kind === "STUDY_GROUP" || i.kind === "GRADE_EXAM")
      }
      return items
    },
    [kindFilter]
  )

  useEffect(() => {
    if (!conflictTarget) return
    const list = byGrade[String(conflictTarget.student.gradeLevel)] ?? []
    const s = list.find((row) => row.id === conflictTarget.student.id)
    if (!s) {
      setConflictTarget(null)
      return
    }
    const cell = s.days[String(conflictTarget.dayOfWeek)]
    const items = filterItems(cell?.items ?? [])
    if (!cell?.hasConflict || items.length <= 1) {
      setConflictTarget(null)
      return
    }
    setConflictTarget({
      student: s,
      dayOfWeek: conflictTarget.dayOfWeek,
      dayLabel: conflictTarget.dayLabel,
      items,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byGrade, filterItems])

  const assignChoices = useMemo(() => {
    if (!assignTarget) return { clubs: [] as ClubOption[], studies: [] as StudyOption[] }
    const { student, dayOfWeek, freeSlots } = assignTarget
    const gradeStr = student.grade

    const clubs = clubOptions.filter((g) => {
      if (!clubMatchesStudentGrade(g.gradeLevels, gradeStr)) return false
      if (g.schedules.length === 0) return false
      const onDay = g.schedules.filter((sch) => sch.dayOfWeek === dayOfWeek)
      if (onDay.length === 0) return false
      // Boş slot ile örtüşen programı olanları öne al — hepsini göster
      if (freeSlots.length === 0) return true
      return onDay.some((sch) =>
        freeSlots.some((slot) =>
          hasTimeConflict(sch.startTime, sch.endTime, slot.startTime, slot.endTime)
        )
      )
    })

    const studies = studyOptions.filter((g) => {
      const levels = g.gradeLevels ?? []
      if (levels.length > 0 && !levels.includes(student.gradeLevel)) return false
      if (g.sessions.length === 0) return false
      const onDay = g.sessions.filter((sess) => sess.dayOfWeek === dayOfWeek)
      if (onDay.length === 0) return false
      if (freeSlots.length === 0) return true
      return onDay.some((sess) =>
        freeSlots.some((slot) =>
          hasTimeConflict(sess.startTime, sess.endTime, slot.startTime, slot.endTime)
        )
      )
    })

    // Eğer boş slota birebir uyan yoksa o günkü tüm uygunları göster
    const clubsFallback =
      clubs.length > 0
        ? clubs
        : clubOptions.filter(
            (g) =>
              clubMatchesStudentGrade(g.gradeLevels, gradeStr) &&
              g.schedules.some((sch) => sch.dayOfWeek === dayOfWeek)
          )
    const studiesFallback =
      studies.length > 0
        ? studies
        : studyOptions.filter((g) => {
            const levels = g.gradeLevels ?? []
            if (levels.length > 0 && !levels.includes(student.gradeLevel)) return false
            return g.sessions.some((sess) => sess.dayOfWeek === dayOfWeek)
          })

    return { clubs: clubsFallback, studies: studiesFallback }
  }, [assignTarget, clubOptions, studyOptions])

  const doAssign = async (kind: "club" | "study", groupId: string) => {
    if (!assignTarget) return
    setBusy(true)
    try {
      const res = await fetch(`/api/students/${assignTarget.student.id}/weekly-schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          kind === "club"
            ? { action: "assign_club_group", clubGroupId: groupId }
            : { action: "assign_study_group", studyGroupId: groupId }
        ),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(data.error || "Atama başarısız")
        return
      }
      setAssignTarget(null)
      await load({ silent: true })
    } finally {
      setBusy(false)
    }
  }

  const openCell = (student: StudentRow, dayOfWeek: number, dayLabel: string) => {
    const cell = student.days[String(dayOfWeek)]
    const items = filterItems(cell?.items ?? [])
    const conflict = !!cell?.hasConflict && items.length > 1
    if (conflict) {
      setAssignTarget(null)
      setConflictTarget({ student, dayOfWeek, dayLabel, items })
      return
    }
    setConflictTarget(null)
    setAssignTarget({
      student,
      dayOfWeek,
      dayLabel,
      freeSlots: cell?.freeSlots ?? [],
    })
  }

  const exportExcel = async () => {
    setExporting(true)
    try {
      const exportGrades =
        bandHint === "lise"
          ? [9, 10, 11, 12]
          : bandHint === "ortaokul"
            ? [5, 6, 7, 8]
            : [5, 6, 7, 8, 9, 10, 11, 12]
      const band =
        bandHint === "ortaokul" || bandHint === "lise" ? bandHint : "all"

      // Aktif sınıf filtresinden bağımsız tüm tabloyu çek
      const res = await fetch(`/api/schedules/student-etut-matrix?band=${band}`, {
        cache: "no-store",
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Matris alınamadı")

      const exportWeekdays: Array<{ dayOfWeek: number; label: string }> =
        Array.isArray(data.weekdays) && data.weekdays.length > 0
          ? data.weekdays
          : weekdays
      const exportByGrade: Record<string, StudentRow[]> =
        data.byGrade && typeof data.byGrade === "object" ? data.byGrade : {}

      const XLSX = await import("xlsx")
      const wb = XLSX.utils.book_new()
      const headers = ["Öğrenci", ...exportWeekdays.map((d) => d.label)]
      const combined: string[][] = [["Sınıf", ...headers]]
      let anyRows = false

      for (const grade of exportGrades) {
        const rows = (exportByGrade[String(grade)] ?? []).filter(filterStudent)
        const aoa: string[][] = [headers]

        for (const s of rows) {
          const name = `${s.firstName} ${s.lastName}`.trim()
          const line = [name]
          for (const d of exportWeekdays) {
            const cell = s.days[String(d.dayOfWeek)]
            const items = filterItems(cell?.items ?? [])
            line.push(
              groupCellItems(items)
                .map(({ item }) => {
                  const meta = itemMeta(item)
                  return meta ? `${shortLabel(item.label)} (${meta})` : shortLabel(item.label)
                })
                .join("\n")
            )
          }
          aoa.push(line)
          combined.push([`${grade}. Sınıf`, name, ...line.slice(1)])
        }

        if (rows.length > 0) anyRows = true
        const ws = XLSX.utils.aoa_to_sheet(aoa)
        ws["!cols"] = [
          { wch: 22 },
          ...exportWeekdays.map(() => ({ wch: 28 })),
        ]
        XLSX.utils.book_append_sheet(wb, ws, `${grade}. Sınıf`.slice(0, 31))
      }

      if (!anyRows) {
        notify("İndirilecek öğrenci yok")
        return
      }

      const wsAll = XLSX.utils.aoa_to_sheet(combined)
      wsAll["!cols"] = [
        { wch: 10 },
        { wch: 22 },
        ...exportWeekdays.map(() => ({ wch: 28 })),
      ]
      // Excel ilk sayfayı açar — tüm sınıflar önde olsun
      XLSX.utils.book_append_sheet(wb, wsAll, "Tüm sınıflar")
      const order = ["Tüm sınıflar", ...exportGrades.map((g) => `${g}. Sınıf`)]
      wb.SheetNames = order.filter((n) => wb.Sheets[n])

      const stamp = isoDateTR()
      const filename = `ogrenci-etut-matrisi-tum-siniflar-${stamp}.xlsx`
      const wbout = XLSX.write(wb, { type: "array", bookType: "xlsx" })
      const blob = new Blob([wbout as BlobPart], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      notify(e instanceof Error ? e.message : "Excel indirilemedi")
    } finally {
      setExporting(false)
    }
  }

  const resolveConflict = async (
    studentId: string,
    assignmentKey: string,
    action: "leave_group" = "leave_group"
  ) => {
    const key = `${action}:${assignmentKey}`
    setBusyKey(key)
    try {
      const res = await fetch("/api/schedules/student-conflicts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, studentId, assignmentKey }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "İşlem başarısız")
        return
      }
      await load({ silent: true })
    } finally {
      setBusyKey(null)
    }
  }

  const loadedStudents = visibleGrades.flatMap((g) => byGrade[String(g)] ?? [])
  const problemCounts = {
    conflict: loadedStudents.filter((s) => s.hasConflict).length,
    empty: loadedStudents.filter((s) => s.hasEmptyDay).length,
  }
  const shownDays = weekdays.filter((d) => day === "all" || d.dayOfWeek === day)

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-gray-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Öğrenci etüt matrisi yükleniyor…
      </div>
    )
  }

  if (error) {
    return <p className="py-6 text-center text-rose-600 text-sm">{error}</p>
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Segmented<number | "all">
          label="Sınıf düzeyi"
          value={activeGrade}
          onChange={setActiveGrade}
          options={[
            { id: "all", label: "Tüm sınıflar" },
            ...(bandHint === "lise"
              ? [9, 10, 11, 12]
              : bandHint === "ortaokul"
                ? [5, 6, 7, 8]
                : [5, 6, 7, 8, 9, 10, 11, 12]
            ).map((g) => ({ id: g, label: `${g}.` })),
          ]}
        />
        <FilterChip
          active={problem === "conflict"}
          onClick={() => setProblem((v) => (v === "conflict" ? "all" : "conflict"))}
        >
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" />
          Çakışan {problemCounts.conflict}
        </FilterChip>
        <FilterChip
          active={problem === "empty"}
          onClick={() => setProblem((v) => (v === "empty" ? "all" : "empty"))}
        >
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-300" />
          Boş günü olan {problemCounts.empty}
        </FilterChip>
        <Button
          size="sm"
          variant="outline"
          className="h-8 px-3 text-xs"
          disabled={exporting}
          onClick={() => void exportExcel()}
        >
          {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Excel
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-8 px-3 text-xs"
          title="Hafta seçerek, ÖÇG konularıyla birlikte Excel indir"
          onClick={() => setWeeklyOpen(true)}
        >
          <CalendarDays className="h-3.5 w-3.5" />
          Haftalık Excel (konulu)
        </Button>
        {weeklyOpen && <StudentWeeklyEtutDialog onClose={() => setWeeklyOpen(false)} />}
        <span className="text-[11px] text-gray-500">Atamak veya çakışmayı çözmek için hücreye tıklayın</span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <div className="flex gap-3 items-stretch min-h-full pb-1">
          {visibleGrades.map((grade) => {
            const rows = (byGrade[String(grade)] ?? []).filter(filterStudent)
            if (rows.length === 0 && (search || problem !== "all")) return null
            return (
              <div
                key={grade}
                className="shrink-0 rounded-xl border border-slate-300 bg-white shadow-sm overflow-hidden min-w-[min(28rem,85vw)] flex flex-col min-h-full"
              >
                <div className="bg-slate-900 text-white px-3 py-2 text-xs font-bold tracking-wide shrink-0">
                  {grade}. SINIF
                  <span className="ml-2 font-normal text-slate-300">{rows.length} öğrenci</span>
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  <table data-print-title={`${grade}. Sınıf`} style={{ zoom }} className="border-collapse text-left w-full border border-slate-200">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-slate-800 text-white">
                        <th className="sticky left-0 z-20 bg-slate-900 border border-slate-200 px-3 py-2 text-[11px] font-semibold min-w-[11rem]">
                          Öğrenci
                        </th>
                        {shownDays.map((d) => (
                          <th
                            key={d.dayOfWeek}
                            className="border border-slate-200 px-2 py-2 text-center text-[11px] font-semibold min-w-[8rem]"
                          >
                            {d.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={1 + shownDays.length}
                            className="px-3 py-6 text-center text-xs text-gray-400"
                          >
                            Öğrenci yok
                          </td>
                        </tr>
                      ) : (
                        rows.map((s) => {
                          const nameBg = s.hasConflict
                            ? "bg-rose-200 text-rose-950"
                            : s.hasEmptyDay
                              ? "bg-sky-100 text-sky-950"
                              : "bg-white text-gray-900"
                          const selected =
                            conflictTarget?.student.id === s.id
                              ? "ring-2 ring-inset ring-indigo-400"
                              : ""
                          return (
                            <tr key={s.id} className={`hover:bg-slate-50/80 ${selected}`}>
                              <td
                                className={`sticky left-0 z-[1] border border-slate-200 px-3 py-1.5 text-[12px] font-medium whitespace-nowrap ${nameBg}`}
                              >
                                {s.firstName} {s.lastName}
                              </td>
                              {shownDays.map((d) => {
                                const cell = s.days[String(d.dayOfWeek)]
                                const items = filterItems(cell?.items ?? [])
                                const freeSlots = cell?.freeSlots ?? []
                                const conflict = !!cell?.hasConflict && items.length > 1
                                const isEmpty = items.length === 0
                                const cellSelected =
                                  conflictTarget?.student.id === s.id &&
                                  conflictTarget.dayOfWeek === d.dayOfWeek

                                return (
                                  <td
                                    key={d.dayOfWeek}
                                    className="border border-slate-200 p-0.5 align-top"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openCell(s, d.dayOfWeek, d.label)}
                                      className={`w-full min-h-[3rem] rounded px-1.5 py-1 text-left transition ${
                                        cellSelected
                                          ? "ring-2 ring-indigo-500"
                                          : ""
                                      } ${
                                        conflict
                                          ? "bg-rose-50 ring-1 ring-rose-300 hover:bg-rose-100"
                                          : isEmpty
                                            ? "hover:bg-emerald-50 border border-dashed border-transparent hover:border-emerald-300"
                                            : freeSlots.length > 0
                                              ? "bg-amber-50/60 ring-1 ring-amber-100 hover:bg-amber-50"
                                              : "bg-slate-50/80 hover:bg-slate-100"
                                      }`}
                                      title={
                                        isEmpty
                                          ? `${d.label}: boş — tıklayarak ata`
                                          : conflict
                                            ? `${d.label}: çakışma — tıkla, alt panelden yönet`
                                            : `${d.label}: düzenlemek için tıkla`
                                      }
                                    >
                                      {isEmpty ? (
                                        <span className="block text-center text-[11px] text-gray-300">
                                          +
                                        </span>
                                      ) : (
                                        <div className="space-y-1">
                                          {(conflict
                                            ? items.map((item) => ({ item, count: 1 }))
                                            : groupCellItems(items)
                                          ).map(({ item: it, count }) => {
                                            const meta = itemMeta(it)
                                            return (
                                              <div key={it.key} className="leading-snug">
                                                <p
                                                  className={`text-[11px] ${
                                                    conflict
                                                      ? "font-semibold text-rose-800"
                                                      : it.kind === "GRADE_EXAM"
                                                        ? "font-semibold text-sky-900"
                                                        : it.kind === "STUDY_GROUP"
                                                          ? "text-violet-900"
                                                          : "text-amber-950"
                                                  }`}
                                                >
                                                  {shortLabel(it.label)}
                                                  {count > 1 && (
                                                    <span className="ml-1 text-[10px] font-normal text-gray-400">
                                                      ×{count}
                                                    </span>
                                                  )}
                                                </p>
                                                {meta && (
                                                  <p className="text-[10px] text-gray-500">{meta}</p>
                                                )}
                                              </div>
                                            )
                                          })}
                                          {freeSlots.length > 0 && (
                                            <p className="text-[10px] text-amber-700/80">
                                              {freeSlots.length} boş etüt
                                            </p>
                                          )}
                                        </div>
                                      )}
                                    </button>
                                  </td>
                                )
                              })}
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {conflictTarget ? (
        <div className="shrink-0 rounded-xl border border-rose-300 bg-rose-50 shadow-sm max-h-[38vh] overflow-y-auto">
          <div className="sticky top-0 z-[1] flex items-start justify-between gap-3 border-b border-rose-200 bg-rose-100/90 px-4 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-rose-950">
                Çakışma · {conflictTarget.student.firstName}{" "}
                {conflictTarget.student.lastName}
              </p>
              <p className="text-[11px] text-rose-800/90">
                {conflictTarget.dayLabel} · {conflictTarget.student.grade} · alttan çöz, tablodan
                çıkmana gerek yok
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0 shrink-0"
              onClick={() => setConflictTarget(null)}
              title="Paneli kapat"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <ul className="divide-y divide-rose-200/80 px-2 py-1">
            {conflictTarget.items.map((it) => {
              const leaveBusy = busyKey === `leave_group:${it.key}`
              const isGradeExam = it.kind === "GRADE_EXAM"
              return (
                <li
                  key={it.key}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 px-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">
                      <span
                        className={
                          isGradeExam
                            ? "text-sky-700"
                            : it.kind === "STUDY_GROUP"
                              ? "text-violet-700"
                              : "text-amber-800"
                        }
                      >
                        {isGradeExam
                          ? "Deneme"
                          : it.kind === "STUDY_GROUP"
                            ? "ÖÇG"
                            : "Kulüp"}
                      </span>
                      {" · "}
                      {it.label}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {it.startTime}–{it.endTime}
                      {isGradeExam
                        ? " · sınıf düzeyi (Etüt denemesinden yönetilir)"
                        : ""}
                    </p>
                  </div>
                  {isGradeExam ? null : (
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 border-rose-400 text-rose-800 hover:bg-rose-100"
                      disabled={busyKey !== null}
                      onClick={() => {
                        const what =
                          it.kind === "STUDY_GROUP"
                            ? "ÖÇG grubundan tamamen çıkarılsın mı?"
                            : "Kulüp grubundan tamamen çıkarılsın mı? (tüm günler iptal olur)"
                        if (
                          !confirm(
                            `${conflictTarget.student.firstName} ${conflictTarget.student.lastName}\n\n${it.label}\n\n${what}`
                          )
                        ) {
                          return
                        }
                        void resolveConflict(
                          conflictTarget.student.id,
                          it.key,
                          "leave_group"
                        )
                      }}
                    >
                      {leaveBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <UserX className="mr-1 h-3.5 w-3.5" />
                          {it.kind === "STUDY_GROUP" ? "Gruptan çıkar" : "Tüm gruptan çıkar"}
                        </>
                      )}
                    </Button>
                  </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      <Dialog
        open={!!assignTarget}
        onOpenChange={(o) => {
          if (!o) setAssignTarget(null)
        }}
      >
        <DialogContent closeOnEscape className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Etüt ataması</DialogTitle>
            <DialogDescription>
              {assignTarget
                ? `${assignTarget.student.firstName} ${assignTarget.student.lastName} · ${assignTarget.dayLabel}`
                : ""}
              {assignTarget && assignTarget.freeSlots.length > 0
                ? ` · Boş: ${assignTarget.freeSlots.map((s) => s.label).join(", ")}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {assignTarget && (
            <div className="space-y-4">
              {(() => {
                const cell = assignTarget.student.days[String(assignTarget.dayOfWeek)]
                const items = cell?.items ?? []
                if (items.length === 0) return null
                return (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-[11px] font-semibold text-slate-700 mb-1">
                      Bu gündeki mevcut atamalar
                      {cell?.hasConflict ? (
                        <span className="ml-1 text-rose-700">(çakışma)</span>
                      ) : null}
                    </p>
                    <ul className="space-y-1">
                      {items.map((it) => (
                        <li key={it.key} className="text-xs text-slate-800">
                          <span
                            className={
                              it.kind === "GRADE_EXAM"
                                ? "text-sky-700"
                                : it.kind === "STUDY_GROUP"
                                  ? "text-violet-700"
                                  : "text-amber-800"
                            }
                          >
                            {it.kind === "GRADE_EXAM"
                              ? "Deneme"
                              : it.kind === "STUDY_GROUP"
                                ? "ÖÇG"
                                : "Kulüp"}
                          </span>
                          {" · "}
                          {it.label}
                          <span className="text-slate-400">
                            {" "}
                            ({it.startTime}–{it.endTime})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })()}

              {(kindFilter === "all" || kindFilter === "club") && (
                <div>
                  <p className="text-xs font-semibold text-amber-900 mb-1.5">
                    Kulüp grupları ({assignChoices.clubs.length})
                  </p>
                  {assignChoices.clubs.length === 0 ? (
                    <p className="text-xs text-gray-500">Bu gün için uygun kulüp grubu yok.</p>
                  ) : (
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {assignChoices.clubs.map((g) => {
                        const onDay = g.schedules.filter(
                          (sch) => sch.dayOfWeek === assignTarget.dayOfWeek
                        )
                        return (
                          <button
                            key={g.id}
                            type="button"
                            disabled={busy}
                            onClick={() => void doAssign("club", g.id)}
                            className="w-full text-left rounded-md border border-amber-200 bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 disabled:opacity-50"
                          >
                            <p className="text-xs font-semibold text-amber-950">
                              {g.clubName} · {g.name}
                            </p>
                            <p className="text-[10px] text-amber-800/80">
                              {onDay.map((s) => `${s.startTime}–${s.endTime}`).join(", ")}
                              {g.teacherName ? ` · ${g.teacherName}` : ""}
                              {` · ${g.memberCount} üye`}
                            </p>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {(kindFilter === "all" || kindFilter === "study") && (
                <div>
                  <p className="text-xs font-semibold text-violet-900 mb-1.5">
                    ÖÇG ({assignChoices.studies.length})
                  </p>
                  {assignChoices.studies.length === 0 ? (
                    <p className="text-xs text-gray-500">Bu gün için uygun ÖÇG yok.</p>
                  ) : (
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {assignChoices.studies.map((g) => {
                        const onDay = g.sessions.filter(
                          (sess) => sess.dayOfWeek === assignTarget.dayOfWeek
                        )
                        return (
                          <button
                            key={g.id}
                            type="button"
                            disabled={busy}
                            onClick={() => void doAssign("study", g.id)}
                            className="w-full text-left rounded-md border border-violet-200 bg-violet-50 hover:bg-violet-100 px-2.5 py-1.5 disabled:opacity-50"
                          >
                            <p className="text-xs font-semibold text-violet-950">{g.name}</p>
                            <p className="text-[10px] text-violet-800/80">
                              {onDay
                                .map(
                                  (s) =>
                                    `${s.startTime}–${s.endTime}${s.topic ? ` ${s.topic}` : ""}`
                                )
                                .join(", ")}
                              {` · ${g.memberCount} üye`}
                            </p>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
