"use client"
import { notify } from "@/lib/notify"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Maximize2,
  Printer,
  School,
  Settings2,
  User,
  Users,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  ClassScheduleGrid,
  useClassSchedules,
} from "@/components/schedules/class-schedule-grid"
import { StudyGroupsPanel } from "@/components/schedules/study-groups-panel"
import { ClubGroupsPanel } from "@/components/schedules/club-groups-panel"
import { DayTemplateEditorDialog } from "@/components/schedules/day-template-editor-dialog"
import { ScheduleCoursesDialog } from "@/components/schedules/schedule-courses-dialog"
import { StudentConflictsDialog } from "@/components/schedules/student-conflicts-dialog"
import { GradeEtutExamsDialog } from "@/components/schedules/grade-etut-exams-dialog"
import { TeacherWorkspace } from "@/components/schedules/teacher-workspace"
import { ScheduleFullscreen, type FullscreenBoard } from "@/components/schedules/schedule-fullscreen"
import {
  ActionMenu,
  EmptyState,
  FilterChip,
  LoadingState,
  MenuItem,
  SearchField,
  Segmented,
  normalizeSearch,
} from "@/components/schedules/schedule-ui"
import { printTables } from "@/lib/schedules/print-tables"
import {
  DEFAULT_LISE_WEEKDAY_SLOTS,
  DEFAULT_ORTAOKUL_WEEKDAY_SLOTS,
  DEFAULT_SATURDAY_SLOTS,
  gradeBandFor,
  gradesForBand,
  type ClassSaturdayMode,
  type GradeBand,
  type LessonSlot,
} from "@/lib/schedules/lesson-slots"
import type { SlotKind } from "@/lib/schedules/day-templates"

type ClassItem = {
  id: string
  name: string
  grade: number
  section: string
  saturdayEnabled?: boolean
  saturdayMode?: ClassSaturdayMode
  _count?: { students?: number; schedules?: number }
}

type ViewMode = "class" | "teacher" | "study" | "club"

const VIEW_MODES: ViewMode[] = ["class", "teacher", "study", "club"]
const BOARDS: FullscreenBoard[] = ["classes", "teachers", "activities", "students"]
/** Sekmeden tam ekrana geçince açılacak tablo */
const BOARD_FOR_VIEW: Record<ViewMode, FullscreenBoard> = {
  class: "classes",
  teacher: "teachers",
  study: "activities",
  club: "activities",
}

export default function DersProgramiPage() {
  const [classes, setClasses] = useState<ClassItem[]>([])
  const [loading, setLoading] = useState(true)
  const [band, setBand] = useState<GradeBand>("all")
  const [classStatus, setClassStatus] = useState<"all" | "empty">("all")
  const [search, setSearch] = useState("")
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>("class")
  const [topicHistoryOpen, setTopicHistoryOpen] = useState(false)
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>("")
  const [userRole, setUserRole] = useState<string | null>(null)
  const [hoursOpen, setHoursOpen] = useState(false)
  const [coursesOpen, setCoursesOpen] = useState(false)
  const [denemeOpen, setDenemeOpen] = useState(false)
  const [board, setBoard] = useState<FullscreenBoard | null>(null)
  const [editSessionId, setEditSessionId] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [conflictsOpen, setConflictsOpen] = useState(false)
  const [urlReady, setUrlReady] = useState(false)
  const classPrintRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const [gradeEtutExams, setGradeEtutExams] = useState<
    Array<{
      id: string
      grade: number
      dayOfWeek: number
      startTime: string
      endTime: string
      title: string
    }>
  >([])
  const [saturdaySaving, setSaturdaySaving] = useState(false)
  const [slotMap, setSlotMap] = useState<{
    ortaokul: Array<LessonSlot & { kind?: SlotKind }>
    lise: Array<LessonSlot & { kind?: SlotKind }>
    ortaokulSaturday: Array<LessonSlot & { kind?: SlotKind }>
    liseSaturday: Array<LessonSlot & { kind?: SlotKind }>
  }>({
    ortaokul: DEFAULT_ORTAOKUL_WEEKDAY_SLOTS,
    lise: DEFAULT_LISE_WEEKDAY_SLOTS,
    ortaokulSaturday: DEFAULT_SATURDAY_SLOTS,
    liseSaturday: DEFAULT_SATURDAY_SLOTS,
  })

  const { schedules, loading: scheduleLoading, reload } = useClassSchedules(
    viewMode === "class" ? selectedClassId : null
  )

  const loadDayTemplates = useCallback(async () => {
    try {
      const res = await fetch("/api/schedules/day-templates?band=all&scope=both", {
        cache: "no-store",
      })
      if (!res.ok) return
      const data = await res.json()
      const templates = Array.isArray(data.templates) ? data.templates : []
      const next = {
        ortaokul: DEFAULT_ORTAOKUL_WEEKDAY_SLOTS as Array<LessonSlot & { kind?: SlotKind }>,
        lise: DEFAULT_LISE_WEEKDAY_SLOTS as Array<LessonSlot & { kind?: SlotKind }>,
        ortaokulSaturday: DEFAULT_SATURDAY_SLOTS as Array<LessonSlot & { kind?: SlotKind }>,
        liseSaturday: DEFAULT_SATURDAY_SLOTS as Array<LessonSlot & { kind?: SlotKind }>,
      }
      for (const t of templates) {
        const scope = t.scope === "saturday" ? "saturday" : "weekday"
        const rows = Array.isArray(t.slots) && t.slots.length > 0 ? t.slots : null
        if (!rows) continue
        if (t.band === "ortaokul") {
          if (scope === "saturday") next.ortaokulSaturday = rows
          else next.ortaokul = rows
        } else if (t.band === "lise") {
          if (scope === "saturday") next.liseSaturday = rows
          else next.lise = rows
        }
      }
      setSlotMap(next)
    } catch {
      /* keep defaults */
    }
  }, [])

  const loadClasses = useCallback(async () => {
    setLoading(true)
    try {
      const role = typeof window !== "undefined" ? localStorage.getItem("auth_role") : null
      const staffId = typeof window !== "undefined" ? localStorage.getItem("staff_id") : null
      setUserRole(role)
      let url = "/api/classes"
      if (role === "counselor" && staffId) {
        url += `?counselorId=${staffId}`
      }
      const res = await fetch(url, { cache: "no-store" })
      if (!res.ok) throw new Error("fail")
      const data = await res.json()
      setClasses(Array.isArray(data.classes) ? data.classes : [])
    } catch {
      setClasses([])
    } finally {
      setLoading(false)
    }
  }, [])

  const loadGradeEtutExams = useCallback(async () => {
    try {
      const res = await fetch("/api/schedules/grade-etut-exams", { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      setGradeEtutExams(Array.isArray(data.exams) ? data.exams : [])
    } catch {
      setGradeEtutExams([])
    }
  }, [])

  useEffect(() => {
    void loadClasses()
    void loadDayTemplates()
    void loadGradeEtutExams()
  }, [loadClasses, loadDayTemplates, loadGradeEtutExams])

  // Sekme ve seçimler adreste tutulur: sayfa yenilenince veya bağlantı paylaşılınca aynı yer açılır
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const mode = VIEW_MODES.find((m) => m === q.get("mod"))
    if (mode) setViewMode(mode)
    if (q.get("sinif")) setSelectedClassId(q.get("sinif"))
    if (q.get("ogretmen")) setSelectedTeacherId(q.get("ogretmen") ?? "")
    setBoard(BOARDS.find((b) => b === q.get("tam")) ?? null)
    setUrlReady(true)
  }, [])

  useEffect(() => {
    if (!urlReady) return
    const q = new URLSearchParams()
    if (viewMode !== "class") q.set("mod", viewMode)
    if (viewMode === "class" && selectedClassId) q.set("sinif", selectedClassId)
    if (viewMode === "teacher" && selectedTeacherId) q.set("ogretmen", selectedTeacherId)
    if (board) q.set("tam", board)
    const qs = q.toString()
    window.history.replaceState(window.history.state, "", qs ? `?${qs}` : window.location.pathname)
  }, [urlReady, viewMode, selectedClassId, selectedTeacherId, board])

  const filteredClasses = useMemo(() => {
    const bandGrades = gradesForBand(band)
    const q = normalizeSearch(search)
    return classes
      .filter((c) => {
        if (bandGrades && !bandGrades.includes(c.grade)) return false
        if (classStatus === "empty" && (c._count?.schedules ?? 0) > 0) return false
        if (!q) return true
        return c.name.toLocaleLowerCase("tr-TR").includes(q)
      })
      .sort((a, b) => a.grade - b.grade || a.section.localeCompare(b.section, "tr"))
  }, [classes, band, classStatus, search])

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId]
  )

  const activeSlots = useMemo(() => {
    const band = selectedClass ? gradeBandFor(selectedClass.grade) : null
    if (band === "lise") return slotMap.lise
    return slotMap.ortaokul
  }, [selectedClass, slotMap])

  const activeSaturdaySlots = useMemo(() => {
    const band = selectedClass ? gradeBandFor(selectedClass.grade) : null
    if (band === "lise") return slotMap.liseSaturday
    return slotMap.ortaokulSaturday
  }, [selectedClass, slotMap])

  const updateSaturdaySettings = async (patch: {
    saturdayEnabled?: boolean
    saturdayMode?: ClassSaturdayMode
  }) => {
    if (!selectedClassId) return
    setSaturdaySaving(true)
    try {
      const res = await fetch(`/api/classes/${selectedClassId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "Cumartesi ayarı kaydedilemedi")
        return
      }
      setClasses((prev) =>
        prev.map((c) =>
          c.id === selectedClassId
            ? {
                ...c,
                saturdayEnabled:
                  patch.saturdayEnabled !== undefined
                    ? patch.saturdayEnabled
                    : c.saturdayEnabled,
                saturdayMode:
                  patch.saturdayMode !== undefined ? patch.saturdayMode : c.saturdayMode,
              }
            : c
        )
      )
    } finally {
      setSaturdaySaving(false)
    }
  }

  // Filtre değişince seçili sınıf korunur; yalnızca geçersizse ilk sınıfa geçilir
  useEffect(() => {
    if (loading || !urlReady || classes.length === 0) return
    if (!selectedClassId || !classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(filteredClasses[0]?.id ?? classes[0].id)
    }
  }, [loading, urlReady, classes, filteredClasses, selectedClassId])

  const teacherWeekdaySlots = useMemo(() => {
    const map = new Map<string, LessonSlot & { kind?: SlotKind; band?: "ortaokul" | "lise" }>()
    for (const s of slotMap.ortaokul) {
      const kind = s.kind ?? "LESSON"
      if (kind === "BREAK") continue
      if (!map.has(s.startTime)) map.set(s.startTime, { ...s, band: "ortaokul" })
    }
    for (const s of slotMap.lise) {
      const kind = s.kind ?? "LESSON"
      if (kind === "BREAK") continue
      if (!map.has(s.startTime)) map.set(s.startTime, { ...s, band: "lise" })
    }
    return [...map.values()].sort((a, b) => a.startTime.localeCompare(b.startTime))
  }, [slotMap])

  const teacherSaturdaySlots = useMemo(() => {
    const map = new Map<string, LessonSlot & { kind?: SlotKind; band?: "ortaokul" | "lise" }>()
    for (const s of slotMap.ortaokulSaturday) {
      const kind = s.kind ?? "LESSON"
      if (kind === "BREAK") continue
      if (!map.has(s.startTime)) map.set(s.startTime, { ...s, band: "ortaokul" })
    }
    for (const s of slotMap.liseSaturday) {
      const kind = s.kind ?? "LESSON"
      if (kind === "BREAK") continue
      if (!map.has(s.startTime)) map.set(s.startTime, { ...s, band: "lise" })
    }
    return [...map.values()].sort((a, b) => a.startTime.localeCompare(b.startTime))
  }, [slotMap])

  const bandClasses = classes.filter((c) => band === "all" || gradeBandFor(c.grade) === band)
  const emptyCount = bandClasses.filter((c) => (c._count?.schedules ?? 0) === 0).length
  const classIndex = filteredClasses.findIndex((c) => c.id === selectedClassId)
  const stepClass = (delta: number) => {
    const next = filteredClasses[classIndex + delta]
    if (next) setSelectedClassId(next.id)
  }
  const gradeGroups = [...new Set(filteredClasses.map((c) => c.grade))].map((grade) => ({
    grade,
    classes: filteredClasses.filter((c) => c.grade === grade),
  }))

  const clearEditSession = useCallback(() => setEditSessionId(null), [])

  /** Tam ekranda yapılan değişiklikler normal görünüme yansısın */
  const refreshAll = () => {
    void reload()
    void loadClasses()
    setRefreshKey((n) => n + 1)
  }

  const closeBoard = () => {
    setBoard(null)
    refreshAll()
  }

  const classWorkspace = (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <section
        aria-label="Sınıf listesi"
        className="flex h-fit flex-col gap-3 rounded-2xl bg-white p-3 shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]"
      >
        <SearchField value={search} onChange={setSearch} placeholder="Sınıf ara" />
        <Segmented<GradeBand>
          label="Kademe"
          value={band}
          onChange={setBand}
          options={[
            { id: "all", label: "Tümü" },
            { id: "ortaokul", label: "Ortaokul" },
            { id: "lise", label: "Lise" },
          ]}
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-gray-500">
            {bandClasses.length} sınıf ·{" "}
            {bandClasses.reduce((n, c) => n + (c._count?.schedules ?? 0), 0)} ders
          </p>
          {(emptyCount > 0 || classStatus === "empty") && (
            <FilterChip
              active={classStatus === "empty"}
              onClick={() => setClassStatus((v) => (v === "empty" ? "all" : "empty"))}
            >
              Programsız {emptyCount}
            </FilterChip>
          )}
        </div>
        <div className="max-h-52 min-h-0 space-y-3 overflow-y-auto lg:max-h-none lg:flex-1">
          {loading && classes.length === 0 ? (
            <LoadingState />
          ) : gradeGroups.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">Sınıf bulunamadı</p>
          ) : (
            gradeGroups.map((g) => (
              <div key={g.grade}>
                <p className="mb-1 text-[11px] font-semibold text-gray-500">{g.grade}. sınıf</p>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-2">
                  {g.classes.map((c) => {
                    const active = c.id === selectedClassId
                    const lessons = c._count?.schedules ?? 0
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-current={active || undefined}
                        onClick={() => setSelectedClassId(c.id)}
                        title={`${lessons} ders · ${c._count?.students ?? 0} öğrenci${c.saturdayEnabled ? " · Cumartesi" : ""}`}
                        className={`min-w-0 rounded-lg border px-2.5 py-1.5 text-left transition ${
                          active
                            ? "border-indigo-400 bg-indigo-50"
                            : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                        }`}
                      >
                        <span className="block truncate text-sm font-semibold text-gray-900">{c.name}</span>
                        <span
                          className={`block truncate text-[11px] ${lessons ? "text-gray-500" : "font-medium text-amber-700"}`}
                        >
                          {lessons ? `${lessons} ders` : "Program yok"}
                          {c.saturdayEnabled ? " · Cmt" : ""}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section aria-label="Sınıf programı" className="min-w-0 space-y-3 rounded-2xl bg-white p-3 shadow-sm sm:p-4">
        {!selectedClass ? (
          loading ? <LoadingState /> : <EmptyState title="Bir sınıf seçin" />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold text-gray-900">{selectedClass.name}</h2>
                <p className="text-xs text-gray-500">
                  {selectedClass._count?.students ?? 0} öğrenci · haftalık {schedules.length} ders · düzenlemek için
                  hücreye tıklayın
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-gray-200 px-3 text-xs font-medium text-gray-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={!!selectedClass.saturdayEnabled}
                    disabled={saturdaySaving}
                    onChange={(e) => void updateSaturdaySettings({ saturdayEnabled: e.target.checked })}
                  />
                  Cumartesi
                </label>
                {selectedClass.saturdayEnabled && (
                  <select
                    aria-label="Cumartesi türü"
                    className="h-9 !w-auto rounded-xl border border-gray-200 bg-white px-2 text-xs text-gray-700"
                    value={selectedClass.saturdayMode === "EXAM_ONLY" ? "EXAM_ONLY" : "FULL"}
                    disabled={saturdaySaving}
                    onChange={(e) =>
                      void updateSaturdaySettings({ saturdayMode: e.target.value as ClassSaturdayMode })
                    }
                  >
                    <option value="FULL">Normal dersler</option>
                    <option value="EXAM_ONLY">Yalnızca deneme</option>
                  </select>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="px-2.5"
                  aria-label="Önceki sınıf"
                  disabled={classIndex <= 0}
                  onClick={() => stepClass(-1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="px-2.5"
                  aria-label="Sonraki sınıf"
                  disabled={classIndex < 0 || classIndex >= filteredClasses.length - 1}
                  onClick={() => stepClass(1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!printTables(classPrintRef.current, `${selectedClass.name} — Haftalık program`)) {
                      notify("Yazdırılacak tablo yok")
                    }
                  }}
                >
                  <Printer className="h-4 w-4" />
                  Yazdır
                </Button>
              </div>
            </div>
            <div ref={classPrintRef}>
              {scheduleLoading && schedules.length === 0 ? (
                <LoadingState label="Program yükleniyor…" />
              ) : (
                <div className={scheduleLoading ? "pointer-events-none opacity-60" : undefined}>
                  <ClassScheduleGrid
                    key={selectedClass.id}
                    classId={selectedClass.id}
                    schedules={schedules}
                    onChanged={() => {
                      void reload()
                      void loadClasses()
                    }}
                    slots={activeSlots}
                    saturdayEnabled={!!selectedClass.saturdayEnabled}
                    saturdayMode={selectedClass.saturdayMode === "EXAM_ONLY" ? "EXAM_ONLY" : "FULL"}
                    saturdaySlots={activeSaturdaySlots}
                    grade={selectedClass.grade}
                    gradeEtutExams={gradeEtutExams}
                  />
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  )

  return (
    <div className="space-y-4 p-3 sm:p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
          <Calendar className="h-6 w-6 text-indigo-600" />
          Ders Programı
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <ActionMenu label="Tanımlar" icon={<Settings2 className="h-4 w-4" />}>
            {(close) => {
              const run = (fn: () => void) => () => {
                close()
                fn()
              }
              return (
                <>
                  <MenuItem
                    icon={<BookOpen className="h-4 w-4" />}
                    title="Ders tanımları"
                    hint="Ders adları ve branşlar"
                    onClick={run(() => setCoursesOpen(true))}
                  />
                  <MenuItem
                    icon={<Clock className="h-4 w-4" />}
                    title="Ders saatleri"
                    hint="Ders, teneffüs ve etüt saatleri"
                    onClick={run(() => setHoursOpen(true))}
                  />
                  <MenuItem
                    icon={<ClipboardList className="h-4 w-4" />}
                    title="Etüt denemesi"
                    hint="Sınıf düzeyine göre deneme saatleri"
                    onClick={run(() => setDenemeOpen(true))}
                  />
                  <div className="my-1 border-t border-gray-100" />
                  <MenuItem
                    icon={<School className="h-4 w-4" />}
                    title="Sınıf yönetimi"
                    onClick={run(() => router.push("/sinif-yonetimi"))}
                  />
                  {(userRole === "admin" || userRole === "principal") && (
                    <MenuItem
                      icon={<ClipboardCheck className="h-4 w-4" />}
                      title="Onay paneli"
                      hint="Bekleyen program değişiklikleri"
                      onClick={run(() => router.push("/onay-paneli"))}
                    />
                  )}
                </>
              )
            }}
          </ActionMenu>
          <Button
            size="sm"
            variant="outline"
            className="border border-amber-300 px-3 text-amber-900 hover:bg-amber-50"
            onClick={() => setConflictsOpen(true)}
          >
            <AlertTriangle className="h-4 w-4" />
            Çakışan öğrenciler
          </Button>
          <Button size="sm" className="px-3" onClick={() => setBoard(BOARD_FOR_VIEW[viewMode])}>
            <Maximize2 className="h-4 w-4" />
            Tam ekran
          </Button>
        </div>
      </div>

      <Segmented<ViewMode>
        label="Program görünümü"
        value={viewMode}
        onChange={(next) => {
          setViewMode(next)
          // Kurucunun ÖÇG'de baktığı ekran konu geçmişi: fazladan tıklamadan açılsın
          if (next === "study" && localStorage.getItem("staff_department") === "KURUCU") setTopicHistoryOpen(true)
        }}
        className="w-full sm:w-auto"
        options={[
          { id: "class", label: "Sınıf", icon: <School className="h-4 w-4" /> },
          { id: "teacher", label: "Öğretmen", icon: <User className="h-4 w-4" /> },
          { id: "study", label: "ÖÇG", icon: <Users className="h-4 w-4" /> },
          { id: "club", label: "Kulüp", icon: <Users className="h-4 w-4" /> },
        ]}
      />

      {viewMode === "class" ? (
        classWorkspace
      ) : viewMode === "teacher" ? (
        <TeacherWorkspace
          key={refreshKey}
          selectedId={selectedTeacherId}
          onSelect={setSelectedTeacherId}
          weekdaySlots={teacherWeekdaySlots}
          saturdaySlots={teacherSaturdaySlots}
        />
      ) : viewMode === "study" ? (
        <StudyGroupsPanel
          refreshKey={refreshKey}
          editSessionId={editSessionId}
          onEditSessionHandled={clearEditSession}
          historyOpen={topicHistoryOpen}
          onHistoryOpenChange={setTopicHistoryOpen}
        />
      ) : (
        <ClubGroupsPanel refreshKey={refreshKey} />
      )}

      {board && (
        <ScheduleFullscreen
          board={board}
          onBoardChange={setBoard}
          onClose={closeBoard}
          classes={classes}
          band={band}
          onBandChange={setBand}
          ortaokulSlots={slotMap.ortaokul}
          liseSlots={slotMap.lise}
          gradeEtutExams={gradeEtutExams}
          onSelectTeacher={(id) => {
            setSelectedTeacherId(id)
            setViewMode("teacher")
            closeBoard()
          }}
          onSelectSession={(id) => {
            setEditSessionId(id)
            setViewMode("study")
            closeBoard()
          }}
        />
      )}

      <DayTemplateEditorDialog
        open={hoursOpen}
        onOpenChange={setHoursOpen}
        onSaved={() => {
          void loadDayTemplates()
          setRefreshKey((n) => n + 1)
        }}
      />
      <ScheduleCoursesDialog open={coursesOpen} onOpenChange={setCoursesOpen} />
      <GradeEtutExamsDialog
        open={denemeOpen}
        onOpenChange={setDenemeOpen}
        onChanged={() => {
          void loadGradeEtutExams()
          setRefreshKey((n) => n + 1)
        }}
      />
      <StudentConflictsDialog
        open={conflictsOpen}
        onOpenChange={(open) => {
          setConflictsOpen(open)
          if (!open) setRefreshKey((n) => n + 1)
        }}
      />
    </div>
  )
}
