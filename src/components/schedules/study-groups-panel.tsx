"use client"
import { notify } from "@/lib/notify"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  History,
  Download,
  LayoutGrid,
  ListChecks,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StudyGroupStudents } from "@/components/schedules/study-group-students"
import { StudySchedulesPanel } from "@/components/schedules/study-schedules-panel"
import { StudyTopicsEditor } from "@/components/schedules/study-topics-editor"
import { StudentWeeklyEtutDialog } from "@/components/schedules/student-weekly-etut-dialog"
import { StudyTopicHistory } from "@/components/schedules/study-topic-history"
import {
  EmptyState,
  FilterChip,
  LoadingState,
  SearchField,
  Segmented,
  TeacherPicker,
  normalizeSearch,
} from "@/components/schedules/schedule-ui"
import { getAuthHeaders } from "@/components/hr/hr-utils"
import { downloadStudyGroupsExcel } from "@/lib/schedules/study-groups-excel"
import { StudyGroupLevelField } from "@/components/schedules/study-group-level-field"
import {
  CLUB_GRADE_LEVELS,
  effectiveClubGradeLevels,
  formatClubGradeLevels,
} from "@/lib/club-grade-levels"
import {
  DAY_NAMES,
  DAY_SHORT,
  DEFAULT_LISE_WEEKDAY_SLOTS,
  DEFAULT_ORTAOKUL_WEEKDAY_SLOTS,
  WEEKDAY_INDEXES,
  gradeBandFor,
  type LessonSlot,
} from "@/lib/schedules/lesson-slots"
import { hasTimeConflict } from "@/lib/schedules/time-conflict"
import { parseStudentGradeLevel } from "@/lib/student-grade-level"

type Teacher = {
  id: string
  firstName: string
  lastName: string
  subject?: string | null
  department?: string | null
}

type Student = {
  id: string
  firstName: string
  lastName: string
  tcNumber: string
  grade: string
}

type StudySession = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
  topic: string
  /** Konuyu en son giren personel */
  topicSetByName?: string | null
  topicSetAt?: string | null
  notes: string | null
  teacher: Teacher
}

type StudyGroup = {
  id: string
  name: string
  gradeLevels: number[]
  notes: string | null
  students: Array<{ student: Student }>
  sessions: StudySession[]
}

type BusyBlock = {
  dayOfWeek: number
  startTime: string
  endTime: string
  label: string
  kind: "class" | "study"
}

type GroupForm = {
  name: string
  gradeLevels: number[]
  notes: string
  studentIds: string[]
}

type SessionForm = {
  teacherId: string
  dayOfWeek: string
  startTime: string
  endTime: string
  room: string
  topic: string
  notes: string
}

type GridSlot = LessonSlot & { kind?: "LESSON" | "BREAK" | "ETUT" }
type SlotBand = "ortaokul" | "lise" | "mixed"

type SessionSlotPick = {
  dayOfWeek: number
  startTime: string
  endTime: string
  teacherId: string
  topic: string
  room: string
}

type SlotTime = { dayOfWeek: number; startTime: string; endTime: string }

function slotPickKey(s: Pick<SessionSlotPick, "dayOfWeek" | "startTime" | "endTime">) {
  return `${s.dayOfWeek}|${s.startTime}|${s.endTime}`
}

const GRADE_LEVELS = [...CLUB_GRADE_LEVELS]

const emptyGroupForm = (): GroupForm => ({
  name: "",
  gradeLevels: [...CLUB_GRADE_LEVELS],
  notes: "",
  studentIds: [],
})

const emptySessionForm = (slots?: GridSlot[]): SessionForm => {
  const first = slots?.find((s) => (s.kind ?? "LESSON") !== "BREAK") ?? slots?.[0]
  return {
    teacherId: "",
    dayOfWeek: "1",
    startTime: first?.startTime ?? "08:40",
    endTime: first?.endTime ?? "09:20",
    room: "",
    topic: "",
    notes: "",
  }
}

/** Teneffüs hariç; aynı başlangıç saati bir kez. */
function assignableSlots(raw: GridSlot[]): GridSlot[] {
  const out: GridSlot[] = []
  const seen = new Set<string>()
  let id = 1
  for (const s of raw) {
    const kind = s.kind ?? "LESSON"
    if (kind === "BREAK") continue
    const key = `${s.startTime}|${s.endTime}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...s, id: id++, kind })
  }
  return out.sort((a, b) => a.startTime.localeCompare(b.startTime))
}

/** Sınıf düzeylerine göre ders saati şablonu. */
function bandForStudyGroup(group: StudyGroup | null): SlotBand {
  if (!group) return "ortaokul"
  const levels = effectiveClubGradeLevels(group.gradeLevels)
  const hasOrta = levels.some((l) => gradeBandFor(l) === "ortaokul")
  const hasLise = levels.some((l) => gradeBandFor(l) === "lise")
  if (hasOrta && hasLise) return "mixed"
  return hasLise ? "lise" : "ortaokul"
}

function slotsForBand(
  band: SlotBand,
  slotMap: { ortaokul: GridSlot[]; lise: GridSlot[] }
): GridSlot[] {
  if (band === "lise") return slotMap.lise
  if (band === "ortaokul") return slotMap.ortaokul
  return assignableSlots([...slotMap.ortaokul, ...slotMap.lise])
}

export function StudyGroupsPanel({
  refreshKey = 0,
  editSessionId = null,
  onEditSessionHandled,
  historyOpen,
  onHistoryOpenChange,
}: {
  refreshKey?: number
  /** Dışarıdan (tam ekran tablosu) düzenlenmesi istenen oturum */
  editSessionId?: string | null
  onEditSessionHandled?: () => void
  /** Konu geçmişi tam ekran açılır; alttaki görünüm (ör. yarım kalan konu girişi) olduğu gibi kalır */
  historyOpen: boolean
  onHistoryOpenChange: (open: boolean) => void
}) {
  const [view, setViewRaw] = useState<"groups" | "week" | "topics">("groups")
  // Konu girişinde kaydedilmemiş değişiklik varsa görünüm değiştirmeden önce sor
  const topicsDirty = useRef(false)
  const setView = (next: "groups" | "week" | "topics" | "history") => {
    if (next === "history") {
      onHistoryOpenChange(true)
      return
    }
    if (next === view) return
    if (view === "topics" && topicsDirty.current && !window.confirm("Kaydedilmemiş konu değişiklikleri kaybolacak. Devam edilsin mi?")) return
    topicsDirty.current = false
    setViewRaw(next)
  }
  const [search, setSearch] = useState("")
  const [levelFilter, setLevelFilter] = useState<number | "all">("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "noStudents" | "noSessions">("all")
  /** Haftalık tabloda tıklanan boş saat: önce grup, sonra öğretmen seçilir */
  const [addSlot, setAddSlot] = useState<SlotTime | null>(null)
  const [addSearch, setAddSearch] = useState("")
  const [presetSlot, setPresetSlot] = useState<SlotTime | null>(null)
  const [showLessons, setShowLessons] = useState(false)
  const busyRequest = useRef(0)
  const [weekKey, setWeekKey] = useState(0)
  const loadedOnce = useRef(false)

  const [groups, setGroups] = useState<StudyGroup[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState<StudyGroup | null>(null)
  const [groupForm, setGroupForm] = useState<GroupForm>(emptyGroupForm)
  const [studentSearch, setStudentSearch] = useState("")
  const [gradeLevelFilter, setGradeLevelFilter] = useState<number | "all">("all")
  /** Yeni grupta düzey elle değiştirilene kadar seçili öğrencilere göre otomatik izlenir. */
  const [levelsAuto, setLevelsAuto] = useState(false)
  const [showSelectedOnly, setShowSelectedOnly] = useState(false)

  const [sessionModalOpen, setSessionModalOpen] = useState(false)
  const [sessionGroup, setSessionGroup] = useState<StudyGroup | null>(null)
  const [editingSession, setEditingSession] = useState<StudySession | null>(null)
  /** Düzenlenen atamanın kayıtlı (işlenmiş) konusu; farklıysa pencere kapanmaz */
  const [committedTopic, setCommittedTopic] = useState("")
  const [topicSaving, setTopicSaving] = useState(false)
  const [topicJustSaved, setTopicJustSaved] = useState(false)
  /** Kapatma, işlenmemiş konu yüzünden engellendi */
  const [topicNudge, setTopicNudge] = useState(false)
  const topicInputRef = useRef<HTMLInputElement>(null)
  const [sessionForm, setSessionForm] = useState<SessionForm>(() => emptySessionForm())
  const [selectedSlots, setSelectedSlots] = useState<SessionSlotPick[]>([])
  const [teacherBusy, setTeacherBusy] = useState<BusyBlock[]>([])
  const [teacherBusyLoading, setTeacherBusyLoading] = useState(false)
  const [slotMap, setSlotMap] = useState<{ ortaokul: GridSlot[]; lise: GridSlot[] }>({
    ortaokul: assignableSlots([...DEFAULT_ORTAOKUL_WEEKDAY_SLOTS]),
    lise: assignableSlots([...DEFAULT_LISE_WEEKDAY_SLOTS]),
  })

  const sessionBand = useMemo(() => bandForStudyGroup(sessionGroup), [sessionGroup])
  const allSlots = useMemo(() => slotsForBand(sessionBand, slotMap), [sessionBand, slotMap])
  const hasEtut = allSlots.some((s) => s.kind === "ETUT")
  // ÖÇG çoğunlukla etütte yapılır; ders saatleri istenirse açılır
  const slots = hasEtut && !showLessons ? allSlots.filter((s) => s.kind === "ETUT") : allSlots

  useEffect(() => {
    setSessionGroup((prev) => (prev ? (groups.find((g) => g.id === prev.id) ?? prev) : prev))
  }, [groups])

  const load = useCallback(async () => {
    // Kayıt sonrası yenilemede liste yerinde kalsın
    if (!loadedOnce.current) setLoading(true)
    setError("")
    try {
      const [groupsRes, teachersRes, studentsRes, templatesRes] = await Promise.all([
        fetch("/api/study-groups", { cache: "no-store" }),
        fetch("/api/staff/pickers?type=teachers-and-counselors", { headers: getAuthHeaders() }),
        fetch("/api/students?limit=3000&gradeBand=k12", { cache: "no-store" }),
        fetch("/api/schedules/day-templates?band=all", { cache: "no-store" }),
      ])
      if (!groupsRes.ok) throw new Error("Gruplar alınamadı")
      const gData = await groupsRes.json()
      setGroups(Array.isArray(gData.groups) ? gData.groups : [])
      loadedOnce.current = true
      setWeekKey((n) => n + 1)

      const tData = teachersRes.ok ? await teachersRes.json() : { staff: [] }
      setTeachers(Array.isArray(tData.staff) ? tData.staff : [])

      const sData = studentsRes.ok ? await studentsRes.json() : { students: [] }
      setStudents(Array.isArray(sData.students) ? sData.students : Array.isArray(sData) ? sData : [])

      if (templatesRes.ok) {
        const tmpl = await templatesRes.json()
        const templates = Array.isArray(tmpl.templates) ? tmpl.templates : []
        const orta = templates.find((t: { band: string }) => t.band === "ortaokul")
        const lise = templates.find((t: { band: string }) => t.band === "lise")
        const ortaSlots = assignableSlots(
          (Array.isArray(orta?.slots) && orta.slots.length > 0
            ? orta.slots
            : DEFAULT_ORTAOKUL_WEEKDAY_SLOTS) as GridSlot[]
        )
        const liseSlots = assignableSlots(
          (Array.isArray(lise?.slots) && lise.slots.length > 0
            ? lise.slots
            : DEFAULT_LISE_WEEKDAY_SLOTS) as GridSlot[]
        )
        setSlotMap({ ortaokul: ortaSlots, lise: liseSlots })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yüklenemedi")
      if (!loadedOnce.current) setGroups([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  const loadTeacherBusy = useCallback(async (teacherId: string, excludeSessionId?: string) => {
    const request = ++busyRequest.current
    if (!teacherId) {
      setTeacherBusy([])
      setTeacherBusyLoading(false)
      return
    }
    setTeacherBusyLoading(true)
    try {
      const [schedRes, sessionRes, clubRes] = await Promise.all([
        fetch(`/api/schedules?teacherId=${teacherId}`, { cache: "no-store" }),
        fetch(`/api/study-groups/sessions?teacherId=${teacherId}`, { cache: "no-store" }),
        fetch("/api/schedules/clubs", { cache: "no-store" }),
      ])
      const schedData = schedRes.ok ? await schedRes.json() : { schedules: [] }
      const sessionData = sessionRes.ok ? await sessionRes.json() : { sessions: [] }
      const clubData = clubRes.ok ? await clubRes.json() : { schedules: [] }

      const blocks: BusyBlock[] = []
      for (const s of Array.isArray(schedData.schedules) ? schedData.schedules : []) {
        blocks.push({
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          label: `${s.subjectName}${s.class?.name ? ` · ${s.class.name}` : ""}`,
          kind: "class",
        })
      }
      for (const sess of Array.isArray(sessionData.sessions) ? sessionData.sessions : []) {
        if (excludeSessionId && sess.id === excludeSessionId) continue
        blocks.push({
          dayOfWeek: sess.dayOfWeek,
          startTime: sess.startTime,
          endTime: sess.endTime,
          label: `ÖÇG: ${sess.studyGroup?.name ?? sess.topic ?? ""}`,
          kind: "study",
        })
      }
      for (const c of Array.isArray(clubData.schedules) ? clubData.schedules : []) {
        const rowInstructor =
          c.instructorId || c.instructor?.id || c.club?.instructorId || c.club?.instructor?.id
        if (rowInstructor !== teacherId) continue
        blocks.push({
          dayOfWeek: c.dayOfWeek,
          startTime: c.startTime,
          endTime: c.endTime,
          label: `Kulüp: ${c.club?.name ?? ""}`,
          kind: "study",
        })
      }
      // Gözetmen olarak atandığı deneme saatleri
      for (const ex of Array.isArray(clubData.gradeEtutExams) ? clubData.gradeEtutExams : []) {
        if (!Array.isArray(ex.proctors) || !ex.proctors.some((p: { teacherId: string }) => p.teacherId === teacherId)) continue
        blocks.push({
          dayOfWeek: ex.dayOfWeek,
          startTime: ex.startTime,
          endTime: ex.endTime,
          label: `Deneme: ${ex.grade}. sınıf`,
          kind: "study",
        })
      }
      if (request === busyRequest.current) setTeacherBusy(blocks)
    } catch {
      if (request === busyRequest.current) setTeacherBusy([])
    } finally {
      if (request === busyRequest.current) setTeacherBusyLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!sessionModalOpen) return
    void loadTeacherBusy(sessionForm.teacherId, editingSession?.id)
  }, [sessionModalOpen, sessionForm.teacherId, editingSession?.id, loadTeacherBusy])

  const studentMatchStats = useMemo(() => {
    const q = studentSearch.trim().toLocaleLowerCase("tr-TR")
    const selectedSet = new Set(groupForm.studentIds)

    const matched = students.filter((s) => {
      if (showSelectedOnly && !selectedSet.has(s.id)) return false
      if (gradeLevelFilter !== "all") {
        const level = parseStudentGradeLevel(s.grade)
        if (level !== gradeLevelFilter) return false
      }
      if (!q) return true
      const full = `${s.firstName} ${s.lastName}`.toLocaleLowerCase("tr-TR")
      const grade = s.grade.toLocaleLowerCase("tr-TR")
      return (
        full.includes(q) ||
        s.tcNumber.includes(q) ||
        grade.includes(q) ||
        full.replace(/\s+/g, "").includes(q.replace(/\s+/g, ""))
      )
    })

    const sorted = [...matched].sort((a, b) => {
      const aSel = selectedSet.has(a.id) ? 0 : 1
      const bSel = selectedSet.has(b.id) ? 0 : 1
      if (aSel !== bSel) return aSel - bSel
      return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "tr")
    })

    const limit = q || gradeLevelFilter !== "all" || showSelectedOnly ? 200 : 80
    return {
      totalMatched: matched.length,
      shown: sorted.slice(0, limit),
      limit,
    }
  }, [students, studentSearch, gradeLevelFilter, showSelectedOnly, groupForm.studentIds])

  const filteredStudents = studentMatchStats.shown

  const selectedStudents = useMemo(() => {
    const map = new Map(students.map((s) => [s.id, s]))
    return groupForm.studentIds
      .map((id) => map.get(id))
      .filter((s): s is Student => Boolean(s))
  }, [groupForm.studentIds, students])

  const selectedStudentLevels = useMemo(() => {
    const set = new Set<number>()
    for (const s of selectedStudents) {
      const n = parseStudentGradeLevel(s.grade)
      if (n != null) set.add(n)
    }
    return [...set].sort((a, b) => a - b)
  }, [selectedStudents])

  useEffect(() => {
    if (!levelsAuto) return
    setGroupForm((prev) => {
      const next = selectedStudentLevels.length > 0 ? selectedStudentLevels : [...CLUB_GRADE_LEVELS]
      const same =
        prev.gradeLevels.length === next.length && next.every((n) => prev.gradeLevels.includes(n))
      return same ? prev : { ...prev, gradeLevels: next }
    })
  }, [levelsAuto, selectedStudentLevels])

  const findBusy = (day: number, start: string, end: string) =>
    teacherBusy.find((b) => b.dayOfWeek === day && hasTimeConflict(b.startTime, b.endTime, start, end))

  /** Grubun o hücredeki mevcut ataması (diğer öğretmenler dahil) */
  const groupSessionAt = (day: number, start: string, end: string) => {
    if (!sessionGroup) return null
    return (
      sessionGroup.sessions.find(
        (s) => s.dayOfWeek === day && s.startTime === start && s.endTime === end
      ) ?? null
    )
  }

  const pendingAt = (day: number, start: string, end: string) =>
    selectedSlots.find(
      (s) => s.dayOfWeek === day && s.startTime === start && s.endTime === end
    ) ?? null

  const isSelectedSlot = (day: number, start: string, end: string) => {
    if (editingSession) {
      return (
        sessionForm.dayOfWeek === String(day) &&
        sessionForm.startTime === start &&
        sessionForm.endTime === end
      )
    }
    const pending = pendingAt(day, start, end)
    // Sol tabloda yalnızca şu an seçili öğretmenin bekleyen hücreleri “Seçildi”
    return Boolean(pending && pending.teacherId === sessionForm.teacherId)
  }

  const toggleSlotPick = (day: number, start: string, end: string) => {
    if (editingSession) {
      setSessionForm((prev) => ({
        ...prev,
        dayOfWeek: String(day),
        startTime: start,
        endTime: end,
      }))
      return
    }

    if (!sessionForm.teacherId) {
      notify("Önce öğretmen seçiniz.")
      return
    }
    const existingGroup = groupSessionAt(day, start, end)
    if (existingGroup) {
      notify(
        `Bu saatte grubun zaten ataması var: ${existingGroup.teacher.firstName} ${existingGroup.teacher.lastName}. ` +
          `Değiştirmek için karttaki atamayı düzenleyin.`
      )
      return
    }

    const key = slotPickKey({ dayOfWeek: day, startTime: start, endTime: end })
    const existingPending = selectedSlots.find((s) => slotPickKey(s) === key)

    // Aynı hücreye tekrar tıklama: aynı öğretmense kaldır, değilse yeni öğretmene çevir
    if (existingPending) {
      if (existingPending.teacherId === sessionForm.teacherId) {
        setSelectedSlots((prev) => prev.filter((s) => slotPickKey(s) !== key))
        return
      }
    }

    const pick: SessionSlotPick = {
      dayOfWeek: day,
      startTime: start,
      endTime: end,
      teacherId: sessionForm.teacherId,
      topic: sessionForm.topic.trim(),
      room: sessionForm.room.trim(),
    }
    setSelectedSlots((prev) => {
      const without = prev.filter((s) => slotPickKey(s) !== key)
      return [...without, pick].sort(
        (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
      )
    })
  }

  const teacherNameById = (id: string) => {
    const t = teachers.find((x) => x.id === id)
    return t ? `${t.firstName} ${t.lastName}` : "Öğretmen"
  }

  const pendingSummary = useMemo(() => {
    const byTeacher = new Map<string, number>()
    for (const s of selectedSlots) {
      byTeacher.set(s.teacherId, (byTeacher.get(s.teacherId) ?? 0) + 1)
    }
    return [...byTeacher.entries()].map(([id, n]) => {
      const t = teachers.find((x) => x.id === id)
      const name = t ? `${t.firstName} ${t.lastName}` : "Öğretmen"
      return `${name} ×${n}`
    })
  }, [selectedSlots, teachers])

  const openCreateGroup = () => {
    setEditingGroup(null)
    setGroupForm(emptyGroupForm())
    setLevelsAuto(true)
    setStudentSearch("")
    setGradeLevelFilter("all")
    setShowSelectedOnly(false)
    setGroupModalOpen(true)
  }

  const openEditGroup = (group: StudyGroup) => {
    const levels = effectiveClubGradeLevels(group.gradeLevels)
    setEditingGroup(group)
    setGroupForm({
      name: group.name,
      gradeLevels: levels,
      notes: group.notes || "",
      studentIds: group.students.map((m) => m.student.id),
    })
    setLevelsAuto(false)
    setStudentSearch("")
    setGradeLevelFilter("all")
    setShowSelectedOnly(false)
    setGroupModalOpen(true)
  }

  const openCreateSession = (group: StudyGroup, slot: SlotTime | null = null) => {
    const bandSlots = slotsForBand(bandForStudyGroup(group), slotMap)
    // Son atamanın öğretmeni, konusu ve dersliği hazır gelsin
    const last = group.sessions[group.sessions.length - 1]
    setSessionGroup(group)
    setEditingSession(null)
    setSessionForm({
      ...emptySessionForm(bandSlots),
      teacherId: last?.teacher.id ?? "",
      topic: last?.topic ?? "",
      room: last?.room ?? "",
    })
    setSelectedSlots([])
    setTeacherBusy([])
    setTeacherBusyLoading(!!last)
    setPresetSlot(slot)
    setShowLessons(
      !!slot &&
        !bandSlots.some(
          (s) => s.kind === "ETUT" && s.startTime === slot.startTime && s.endTime === slot.endTime
        )
    )
    setSessionModalOpen(true)
  }

  const changeTeacher = (teacherId: string) => {
    if (teacherId === sessionForm.teacherId) return
    // Önceki öğretmenin konusuz seçimleri o anki konu ve dersliği alsın
    setSelectedSlots((prev) =>
      prev.map((s) => ({
        ...s,
        topic: s.topic || sessionForm.topic.trim(),
        room: s.room || (s.teacherId === sessionForm.teacherId ? sessionForm.room.trim() : ""),
      }))
    )
    setTeacherBusyLoading(true)
    setSessionForm((prev) => ({ ...prev, teacherId }))
  }

  // Haftalık tablodan gelen saat, öğretmen o saatte boşsa kendiliğinden seçilir
  useEffect(() => {
    if (!presetSlot || !sessionModalOpen || !sessionForm.teacherId || teacherBusyLoading) return
    const taken =
      groupSessionAt(presetSlot.dayOfWeek, presetSlot.startTime, presetSlot.endTime) ||
      findBusy(presetSlot.dayOfWeek, presetSlot.startTime, presetSlot.endTime)
    if (taken) {
      notify("Öğretmen veya grup seçtiğiniz saatte dolu. Başka öğretmen ya da saat seçin.", "warning")
    } else {
      setSelectedSlots([
        {
          ...presetSlot,
          teacherId: sessionForm.teacherId,
          topic: "",
          room: "",
        },
      ])
      setPresetSlot(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetSlot, sessionModalOpen, sessionForm.teacherId, teacherBusyLoading])

  const openEditSession = (group: StudyGroup, session: StudySession) => {
    setSessionGroup(group)
    setEditingSession(session)
    setPresetSlot(null)
    setTeacherBusyLoading(true)
    setShowLessons(
      !slotsForBand(bandForStudyGroup(group), slotMap).some(
        (s) => s.kind === "ETUT" && s.startTime === session.startTime && s.endTime === session.endTime
      )
    )
    setSelectedSlots([])
    setSessionForm({
      teacherId: session.teacher.id,
      dayOfWeek: String(session.dayOfWeek),
      startTime: session.startTime,
      endTime: session.endTime,
      room: session.room || "",
      topic: session.topic,
      notes: session.notes || "",
    })
    setCommittedTopic(session.topic)
    setTopicJustSaved(false)
    setTopicNudge(false)
    setSessionModalOpen(true)
  }

  const openSessionById = useCallback(
    (sessionId: string) => {
      const group = groups.find((g) => g.sessions.some((s) => s.id === sessionId))
      const session = group?.sessions.find((s) => s.id === sessionId)
      if (group && session) openEditSession(group, session)
      else notify("Atama bulunamadı. Liste yenilenmiş olabilir.")
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca bu verilere bağlı
    [groups, slotMap]
  )

  useEffect(() => {
    if (!editSessionId || loading) return
    openSessionById(editSessionId)
    onEditSessionHandled?.()
  }, [editSessionId, loading, openSessionById, onEditSessionHandled])

  const topicDirty = !!editingSession && sessionForm.topic.trim() !== committedTopic.trim()
  /** Pencere açıkken yenilenen listeden atamanın güncel hâli (konuyu kimin girdiği için) */
  const liveSession = useMemo(
    () => (editingSession ? groups.flatMap((g) => g.sessions).find((x) => x.id === editingSession.id) ?? editingSession : null),
    [groups, editingSession]
  )

  /** Yalnızca konuyu kaydeder (gün/saat/öğretmen değişmez). */
  const commitTopic = async () => {
    if (!editingSession || topicSaving) return
    const topic = sessionForm.topic.trim()
    if (!topic) {
      notify("Konu boş bırakılamaz.")
      topicInputRef.current?.focus()
      return
    }
    setTopicSaving(true)
    try {
      const res = await fetch("/api/study-groups/topics", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates: [{ id: editingSession.id, topic }] }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "Konu kaydedilemedi")
        return
      }
      setCommittedTopic(topic)
      setSessionForm((f) => ({ ...f, topic }))
      setTopicJustSaved(true)
      setTopicNudge(false)
      void load()
    } catch {
      notify("Konu kaydedilemedi")
    } finally {
      setTopicSaving(false)
    }
  }

  const discardTopic = () => {
    setSessionForm((f) => ({ ...f, topic: committedTopic }))
    setTopicNudge(false)
  }

  const closeSessionModal = () => {
    if (topicDirty) {
      setTopicNudge(true)
      topicInputRef.current?.focus()
      return
    }
    if (
      selectedSlots.length > 0 &&
      !confirm(`${selectedSlots.length} kaydedilmemiş seçim var. Kapatılsın mı?`)
    ) {
      return
    }
    setSelectedSlots([])
    setSessionModalOpen(false)
  }

  const groupCounts = useMemo(
    () => ({
      noStudents: groups.filter((g) => g.students.length === 0).length,
      noSessions: groups.filter((g) => g.sessions.length === 0).length,
    }),
    [groups]
  )

  const visibleGroups = useMemo(() => {
    const q = normalizeSearch(search)
    return groups
      .filter((g) => {
        if (levelFilter !== "all" && !effectiveClubGradeLevels(g.gradeLevels).includes(levelFilter)) return false
        if (statusFilter === "noStudents" && g.students.length > 0) return false
        if (statusFilter === "noSessions" && g.sessions.length > 0) return false
        if (!q) return true
        const hay = [
          g.name,
          ...g.students.map((m) => `${m.student.firstName} ${m.student.lastName}`),
          ...g.sessions.map((s) => `${s.teacher.firstName} ${s.teacher.lastName} ${s.topic}`),
        ].join(" ")
        return hay.toLocaleLowerCase("tr-TR").includes(q)
      })
      .sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true }))
  }, [groups, search, levelFilter, statusFilter])

  const toggleStudent = (id: string) => {
    setGroupForm((prev) => ({
      ...prev,
      studentIds: prev.studentIds.includes(id)
        ? prev.studentIds.filter((x) => x !== id)
        : [...prev.studentIds, id],
    }))
  }

  const selectVisibleStudents = () => {
    setGroupForm((prev) => {
      const next = new Set(prev.studentIds)
      for (const s of filteredStudents) next.add(s.id)
      return { ...prev, studentIds: [...next] }
    })
  }

  const clearVisibleStudents = () => {
    const visible = new Set(filteredStudents.map((s) => s.id))
    setGroupForm((prev) => ({
      ...prev,
      studentIds: prev.studentIds.filter((id) => !visible.has(id)),
    }))
  }

  const clearAllStudents = () => {
    setGroupForm((prev) => ({ ...prev, studentIds: [] }))
    setShowSelectedOnly(false)
  }

  const saveGroup = async () => {
    if (!groupForm.name.trim()) {
      notify("Grup adı zorunludur. Öğrenciler şimdi veya sonra eklenebilir.")
      return
    }
    if (groupForm.gradeLevels.length === 0) {
      notify("En az bir sınıf düzeyi seçiniz (veya Tüm sınıflar).")
      return
    }
    setBusy(true)
    try {
      const url = editingGroup ? `/api/study-groups/${editingGroup.id}` : "/api/study-groups"
      const method = editingGroup ? "PUT" : "POST"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: groupForm.name.trim(),
          gradeLevels: groupForm.gradeLevels,
          notes: groupForm.notes.trim() || null,
          studentIds: groupForm.studentIds,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "Kayıt başarısız")
        return
      }
      setGroupModalOpen(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const saveSession = async () => {
    if (!sessionGroup) return

    if (editingSession) {
      if (!sessionForm.teacherId || !sessionForm.topic.trim()) {
        notify("Öğretmen ve konu zorunludur.")
        return
      }
      setBusy(true)
      try {
        const res = await fetch(`/api/study-groups/sessions/${editingSession.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teacherId: sessionForm.teacherId,
            dayOfWeek: parseInt(sessionForm.dayOfWeek, 10),
            startTime: sessionForm.startTime,
            endTime: sessionForm.endTime,
            room: sessionForm.room.trim() || null,
            topic: sessionForm.topic.trim(),
            notes: sessionForm.notes.trim() || null,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          notify((data as { error?: string }).error || "Atama kaydedilemedi")
          return
        }
        setSessionModalOpen(false)
        setSelectedSlots([])
        await load()
      } finally {
        setBusy(false)
      }
      return
    }

    if (selectedSlots.length === 0) {
      notify("En az bir gün/ders saati seçiniz.")
      return
    }

    const picks = selectedSlots.map((s) => ({
      ...s,
      topic: s.topic || sessionForm.topic.trim(),
      room: s.room || (s.teacherId === sessionForm.teacherId ? sessionForm.room.trim() : ""),
    }))
    if (picks.some((s) => !s.teacherId || !s.topic)) {
      notify("Konu zorunludur. Konuyu yazıp yeniden kaydedin.")
      return
    }

    setBusy(true)
    try {
      const errors: string[] = []
      const failed: SessionSlotPick[] = []
      let okCount = 0
      for (const slot of picks) {
        const res = await fetch("/api/study-groups/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studyGroupId: sessionGroup.id,
            teacherId: slot.teacherId,
            dayOfWeek: slot.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room.trim() || null,
            topic: slot.topic.trim(),
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          failed.push(slot)
          errors.push(
            `${DAY_NAMES[slot.dayOfWeek]} ${slot.startTime} (${teacherNameById(slot.teacherId)}): ${
              (data as { error?: string }).error || "hata"
            }`
          )
        } else {
          okCount++
        }
      }
      if (errors.length > 0) {
        notify(
          (okCount > 0 ? `${okCount} atama kaydedildi.\n\n` : "") +
            `Kaydedilemeyenler:\n${errors.join("\n")}`
        )
        // Kaydedilemeyenler düzeltilebilsin diye pencere açık kalır
        setSelectedSlots(failed)
        await load()
        return
      }
      setSessionModalOpen(false)
      setSelectedSlots([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const removeGroup = async (id: string) => {
    if (!confirm("Bu çalışma grubunu ve tüm atamalarını silmek istediğinize emin misiniz?")) return
    setBusy(true)
    try {
      const res = await fetch(`/api/study-groups/${id}`, { method: "DELETE" })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        notify((data as { error?: string }).error || "Silinemedi")
        return
      }
      if (editingGroup?.id === id) setGroupModalOpen(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const removeSession = async (sessionId: string) => {
    if (!confirm("Bu program atamasını silmek istediğinize emin misiniz?")) return
    setBusy(true)
    try {
      const res = await fetch(`/api/study-groups/sessions/${sessionId}`, { method: "DELETE" })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        notify((data as { error?: string }).error || "Atama silinemedi")
        return
      }
      if (editingSession?.id === sessionId) setSessionModalOpen(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const selectedTeacher = teachers.find((t) => t.id === sessionForm.teacherId)

  const [exporting, setExporting] = useState(false)
  /** Excel: gün seçilirse o günün ÖÇG panosu, "Tüm gruplar" ise grup listesi */
  const [exportOpen, setExportOpen] = useState(false)
  const [weeklyOpen, setWeeklyOpen] = useState(false)
  const [boardDay, setBoardDay] = useState<number | null>(null)
  const downloadDailyBoard = async (day: number) => {
    setBoardDay(day)
    try {
      const res = await fetch(`/api/study-groups/daily-board?day=${day}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      })
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        notify(json.error || "ÖÇG panosu indirilemedi")
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${DAY_NAMES[day % 7]} ÖÇG Programı.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setExportOpen(false)
    } finally {
      setBoardDay(null)
    }
  }
  const filtered = !!search.trim() || levelFilter !== "all" || statusFilter !== "all"
  const exportExcel = async () => {
    const list = view === "groups" && filtered ? visibleGroups : groups
    if (list.length === 0) {
      notify("İndirilecek ÖÇG yok")
      return
    }
    setExporting(true)
    try {
      const note =
        view === "groups" && filtered
          ? [
              levelFilter !== "all" ? `${levelFilter}. sınıf` : "",
              statusFilter === "noSessions" ? "programsız" : statusFilter === "noStudents" ? "öğrencisiz" : "",
              search.trim() ? `“${search.trim()}” araması` : "",
            ]
              .filter(Boolean)
              .join(", ") + " filtresi"
          : undefined
      await downloadStudyGroupsExcel(list, note)
      setExportOpen(false)
    } catch {
      notify("Excel oluşturulamadı")
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label="ÖÇG görünümü"
            value={view as "groups" | "week" | "topics" | "history"}
            onChange={setView}
            options={[
              {
                id: "groups" as const,
                label: "Gruplar",
                icon: <LayoutGrid className="h-3.5 w-3.5" />,
                count: groups.length,
              },
              {
                id: "week" as const,
                label: "Haftalık program",
                icon: <CalendarDays className="h-3.5 w-3.5" />,
                count: groups.reduce((n, g) => n + g.sessions.length, 0),
              },
              {
                id: "topics" as const,
                label: "Konu girişi",
                icon: <ListChecks className="h-3.5 w-3.5" />,
              },
              {
                id: "history" as const,
                label: "Konu geçmişi",
                icon: <History className="h-3.5 w-3.5" />,
              },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setWeeklyOpen(true)}
              title="Öğrencilerin haftalık etüt programını sınıf sınıf Excel olarak indir"
            >
              <CalendarDays className="h-4 w-4" />
              Öğrenci programı
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={groups.length === 0}
              onClick={() => setExportOpen(true)}
              title="Gün seçerek ÖÇG programını Excel olarak indir"
            >
              <Download className="h-4 w-4" />
              Excel
            </Button>
            <Button size="sm" onClick={openCreateGroup}>
              <Plus className="h-4 w-4" />
              Yeni grup
            </Button>
          </div>
        </div>
        {view === "groups" && (
          <div className="flex flex-wrap items-center gap-2">
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Grup, öğrenci, öğretmen veya konu ara"
              className="w-full sm:w-80"
            />
            <select
              aria-label="Sınıf düzeyi"
              className="h-9 !w-auto rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700"
              value={String(levelFilter)}
              onChange={(e) => setLevelFilter(e.target.value === "all" ? "all" : Number(e.target.value))}
            >
              <option value="all">Tüm düzeyler</option>
              {GRADE_LEVELS.map((g) => (
                <option key={g} value={g}>
                  {g}. sınıf
                </option>
              ))}
            </select>
            <FilterChip
              active={statusFilter === "noSessions"}
              onClick={() => setStatusFilter((v) => (v === "noSessions" ? "all" : "noSessions"))}
            >
              Programsız {groupCounts.noSessions}
            </FilterChip>
            <FilterChip
              active={statusFilter === "noStudents"}
              onClick={() => setStatusFilter((v) => (v === "noStudents" ? "all" : "noStudents"))}
            >
              Öğrencisiz {groupCounts.noStudents}
            </FilterChip>
          </div>
        )}
      </div>

      {error && groups.length > 0 && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>
      )}

      {loading ? (
        <LoadingState />
      ) : error && groups.length === 0 ? (
        <EmptyState
          title={error}
          action={
            <Button size="sm" variant="outline" onClick={() => void load()}>
              Yeniden dene
            </Button>
          }
        />
      ) : view === "topics" ? (
        <StudyTopicsEditor
          onSaved={() => void load()}
          onDirtyChange={(d) => {
            topicsDirty.current = d
          }}
        />
      ) : view === "week" ? (
        <div className="rounded-2xl bg-white p-3 shadow-sm sm:p-4">
          <StudySchedulesPanel refreshKey={weekKey} onSelectSession={openSessionById}
            onAddAt={(slot) => {
              setAddSearch("")
              setAddSlot(slot)
            }}
          />
        </div>
      ) : groups.length === 0 ? (
        <EmptyState title="Henüz özel çalışma grubu yok" hint="“Yeni grup” ile oluşturabilirsiniz." />
      ) : visibleGroups.length === 0 ? (
        <EmptyState
          title="Filtrelere uyan grup yok"
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSearch("")
                setLevelFilter("all")
                setStatusFilter("all")
              }}
            >
              Filtreleri temizle
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleGroups.map((group) => (
            <StudyGroupCard
              key={group.id}
              group={group}
              students={students}
              busy={busy}
              onEdit={() => openEditGroup(group)}
              onRemove={() => void removeGroup(group.id)}
              onAssign={() => openCreateSession(group)}
              onEditSession={(sess) => openEditSession(group, sess)}
              onRemoveSession={(id) => void removeSession(id)}
              onStudentsChanged={load}
            />
          ))}
        </div>
      )}

      <Dialog open={!!addSlot} onOpenChange={(open) => !open && setAddSlot(null)}>
        <DialogContent closeOnEscape className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {addSlot
                ? `${DAY_NAMES[addSlot.dayOfWeek]} ${addSlot.startTime}–${addSlot.endTime} — grup seçin`
                : ""}
            </DialogTitle>
          </DialogHeader>
          {addSlot &&
            (() => {
              const q = normalizeSearch(addSearch)
              const free = groups
                .filter(
                  (g) =>
                    g.name.toLocaleLowerCase("tr-TR").includes(q) &&
                    !g.sessions.some(
                      (s) =>
                        s.dayOfWeek === addSlot.dayOfWeek &&
                        hasTimeConflict(s.startTime, s.endTime, addSlot.startTime, addSlot.endTime)
                    )
                )
                .sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true }))
              const choose = (g: StudyGroup) => {
                setAddSlot(null)
                openCreateSession(g, addSlot)
              }
              return (
                <div className="space-y-2">
                  <Input
                    autoFocus
                    value={addSearch}
                    placeholder="Grup ara, Enter ile ilkini seç"
                    onChange={(e) => setAddSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && free[0]) {
                        e.preventDefault()
                        choose(free[0])
                      }
                    }}
                  />
                  <div className="max-h-72 overflow-y-auto">
                    {free.length === 0 ? (
                      <p className="py-6 text-center text-sm text-gray-500">Bu saatte boş grup yok</p>
                    ) : (
                      free.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => choose(g)}
                          className="flex w-full justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-violet-50"
                        >
                          <span className="font-medium text-gray-900">{g.name}</span>
                          <span className="text-xs text-gray-500">
                            {g.students.length} öğrenci · {g.sessions.length} etüt
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )
            })()}
        </DialogContent>
      </Dialog>

      {/* Grup oluştur / öğrenci düzenle */}
      <Dialog
        open={groupModalOpen}
        onOpenChange={(open) => {
          if (!open) setGroupModalOpen(false)
          else setGroupModalOpen(true)
        }}
      >
        <DialogContent closeOnEscape className="max-w-3xl w-[min(96vw,48rem)] max-h-[92vh] overflow-y-auto p-0">
          <div className="sticky top-0 z-10 border-b bg-white px-6 pt-6 pb-4">
            <DialogHeader className="pr-8 mb-0">
              <DialogTitle className="text-xl">
                {editingGroup ? "Grubu ve öğrencileri düzenle" : "Yeni çalışma grubu"}
              </DialogTitle>
            </DialogHeader>
          </div>

          <div className="px-6 py-5 space-y-6">
            <section className="space-y-3">
              <StepTitle n={1} title="Grup bilgileri" />
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="study-group-name">Grup adı *</Label>
                  <Input
                    id="study-group-name"
                    className="mt-1.5"
                    value={groupForm.name}
                    onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                    placeholder="Örn: 8. sınıf Matematik etüdü"
                  />
                  <p className="mt-1 text-[11px] text-gray-500">Kartlarda ve haftalık programda bu ad görünür.</p>
                </div>
                <div>
                  <Label htmlFor="study-group-notes">
                    Not <span className="font-normal text-gray-400">(opsiyonel)</span>
                  </Label>
                  <Input
                    id="study-group-notes"
                    className="mt-1.5"
                    value={groupForm.notes}
                    onChange={(e) => setGroupForm({ ...groupForm, notes: e.target.value })}
                    placeholder="Yalnızca yöneticilerin göreceği iç not"
                  />
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <StepTitle
                n={2}
                title="Hangi sınıf düzeyindeki öğrenciler için?"
                hint="Bu bir ders veya şube seçimi değildir. Grubun hitap ettiği kademeyi belirtir; program atarken hangi ders saatlerinin gösterileceğini ve kartlardaki etiketi belirler."
              />
              <StudyGroupLevelField
                value={groupForm.gradeLevels}
                onChange={(gradeLevels) => {
                  setLevelsAuto(false)
                  setGroupForm((prev) => ({ ...prev, gradeLevels }))
                }}
                studentLevels={selectedStudentLevels}
                auto={levelsAuto}
              />
            </section>

            <section className="space-y-3">
            <StepTitle n={3} title="Öğrenciler" />
            <div className="rounded-2xl border border-violet-100 bg-violet-50/30 p-4 space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-violet-900">
                    {groupForm.studentIds.length} öğrenci seçili
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Şimdi veya sonra ekleyebilirsiniz; grup kartından da ekleyip çıkarabilirsiniz.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={showSelectedOnly ? "default" : "outline"}
                    onClick={() => setShowSelectedOnly((v) => !v)}
                    disabled={groupForm.studentIds.length === 0}
                  >
                    Seçilenler
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={selectVisibleStudents}
                    disabled={filteredStudents.length === 0}
                  >
                    Görünenleri seç
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={clearVisibleStudents}
                    disabled={filteredStudents.length === 0}
                  >
                    Görünenleri kaldır
                  </Button>
                  {groupForm.studentIds.length > 0 && (
                    <Button type="button" size="sm" variant="ghost" onClick={clearAllStudents}>
                      Tümünü temizle
                    </Button>
                  )}
                </div>
              </div>

              {selectedStudents.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-xl border border-violet-100 bg-white p-2">
                  {selectedStudents.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleStudent(s.id)}
                      title="Kaldırmak için tıkla"
                      className="inline-flex items-center gap-1 rounded-full bg-violet-100 text-violet-900 px-2.5 py-1 text-xs font-medium hover:bg-violet-200"
                    >
                      {s.firstName} {s.lastName}
                      <span className="text-violet-600/80">· {s.grade}</span>
                      <X className="h-3 w-3 opacity-70" />
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-gray-500">Listeyi süz:</span>
                <Button
                  type="button"
                  size="sm"
                  variant={gradeLevelFilter === "all" ? "default" : "outline"}
                  className="h-8"
                  onClick={() => setGradeLevelFilter("all")}
                >
                  Tümü
                </Button>
                {(GRADE_LEVELS).map((g) => (
                  <Button
                    key={g}
                    type="button"
                    size="sm"
                    variant={gradeLevelFilter === g ? "default" : "outline"}
                    className="h-8"
                    onClick={() => setGradeLevelFilter(g)}
                  >
                    {g}. sınıf
                  </Button>
                ))}
              </div>

              <div className="relative">
                <Input
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Ad, soyad, TC veya sınıf yazın"
                  className="pl-9 h-11"
                  autoComplete="off"
                />
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                {studentSearch && (
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    onClick={() => setStudentSearch("")}
                    aria-label="Aramayı temizle"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <p className="text-xs text-gray-500">
                {studentMatchStats.totalMatched} sonuç
                {studentMatchStats.totalMatched > studentMatchStats.limit
                  ? ` · ilk ${studentMatchStats.limit} gösteriliyor`
                  : null}
              </p>

              <div className="max-h-72 overflow-y-auto rounded-xl border border-gray-200 divide-y bg-white">
                {filteredStudents.length === 0 ? (
                  <p className="text-sm text-gray-500 p-6 text-center">Öğrenci bulunamadı</p>
                ) : (
                  filteredStudents.map((s) => {
                    const checked = groupForm.studentIds.includes(s.id)
                    return (
                      <label
                        key={s.id}
                        className={`flex items-start gap-3 px-4 py-2.5 cursor-pointer hover:bg-violet-50/60 ${
                          checked ? "bg-violet-50" : ""
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={checked}
                          onChange={() => toggleStudent(s.id)}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-900">
                            {s.firstName} {s.lastName}
                          </p>
                          <p className="text-xs text-gray-500">
                            {s.grade} · {s.tcNumber}
                          </p>
                        </div>
                      </label>
                    )
                  })
                )}
              </div>
            </div>
            </section>
          </div>

          <div className="sticky bottom-0 border-t bg-white px-6 py-4 flex flex-col sm:flex-row gap-3">
            <p className="text-xs text-gray-500 sm:flex-1 self-center">
              Program ataması grup kartındaki “Program ata” ile yapılır.
            </p>
            <Button
              variant="outline"
              className="sm:w-28"
              onClick={() => setGroupModalOpen(false)}
              disabled={busy}
            >
              İptal
            </Button>
            <Button className="sm:w-36" onClick={() => void saveGroup()} disabled={busy}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : editingGroup ? (
                "Güncelle"
              ) : (
                "Oluştur"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Program ataması */}
      <Dialog
        open={sessionModalOpen}
        onOpenChange={(open) => {
          if (!open) closeSessionModal()
          else setSessionModalOpen(true)
        }}
      >
        <DialogContent
          closeOnEscape
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !busy) {
              e.preventDefault()
              void saveSession()
            }
          }}
          className="max-w-[96vw] w-[96vw] max-h-[94vh] overflow-y-auto p-0">
          <div className="sticky top-0 z-10 border-b bg-white px-6 pt-6 pb-4">
            <DialogHeader className="pr-8 mb-0">
              <DialogTitle className="text-xl">
                {editingSession ? "Atamayı düzenle" : "Program ata"}
                {sessionGroup ? ` — ${sessionGroup.name}` : ""}
              </DialogTitle>
            </DialogHeader>
          </div>

          <div className="min-h-[22rem] px-6 py-5 space-y-6">
            <div className="grid gap-4 lg:grid-cols-[1fr_1fr_160px]">
              <div>
                <Label>Öğretmen / Rehberlik *</Label>
                <div className="mt-1.5">
                  <TeacherPicker
                    autoFocus
                    teachers={teachers}
                    value={sessionForm.teacherId}
                    onChange={changeTeacher}
                  />
                </div>
              </div>
              <div>
                <Label>Konu *</Label>
                <div className="mt-1.5 flex gap-2">
                  <Input
                    ref={topicInputRef}
                    className={
                      topicNudge
                        ? "border-amber-400 ring-2 ring-amber-200"
                        : topicDirty
                          ? "border-amber-300"
                          : undefined
                    }
                    value={sessionForm.topic}
                    list="ocg-topics"
                    autoComplete="off"
                    onChange={(e) => {
                      setSessionForm({ ...sessionForm, topic: e.target.value })
                      setTopicJustSaved(false)
                    }}
                    onKeyDown={(e) => {
                      if (editingSession && e.key === "Enter" && !e.ctrlKey && !e.metaKey && topicDirty) {
                        e.preventDefault()
                        void commitTopic()
                      }
                    }}
                    placeholder="Öğretmenin göreceği konu"
                  />
                  {editingSession && (
                    <Button
                      type="button"
                      className={
                        topicDirty
                          ? "shrink-0 bg-amber-500 text-white hover:bg-amber-600"
                          : "shrink-0"
                      }
                      variant={topicDirty ? "default" : "outline"}
                      disabled={!topicDirty || topicSaving || busy}
                      onClick={() => void commitTopic()}
                      title="Konuyu hemen kaydeder"
                    >
                      {topicSaving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : topicDirty ? (
                        "Konuyu işle"
                      ) : (
                        <>
                          <Check className="h-4 w-4" />
                          İşlendi
                        </>
                      )}
                    </Button>
                  )}
                </div>
                {editingSession && topicDirty ? (
                  <p
                    role="alert"
                    className={
                      topicNudge
                        ? "mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800"
                        : "mt-1.5 text-xs text-amber-700"
                    }
                  >
                    Konu değişti ama henüz işlenmedi. “Konuyu işle”ye basmadan pencere kapanmaz.{" "}
                    <button type="button" className="underline underline-offset-2" onClick={discardTopic}>
                      Değişikliği geri al
                    </button>
                  </p>
                ) : editingSession && topicJustSaved ? (
                  <p className="mt-1.5 text-xs text-emerald-700">Konu kaydedildi.</p>
                ) : liveSession?.topicSetByName ? (
                  <p className="mt-1.5 text-xs text-gray-500">
                    Konuyu giren: <span className="font-medium text-gray-700">{liveSession.topicSetByName}</span>
                    {liveSession.topicSetAt
                      ? ` · ${new Date(liveSession.topicSetAt).toLocaleString("tr-TR", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Europe/Istanbul",
                        })}`
                      : ""}
                  </p>
                ) : null}
                <datalist id="ocg-topics">
                  {[...new Set(groups.flatMap((g) => g.sessions.map((s) => s.topic)))].map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>
              <div>
                <Label>Derslik</Label>
                <Input
                  className="mt-1.5"
                  value={sessionForm.room}
                  onChange={(e) => setSessionForm({ ...sessionForm, room: e.target.value })}
                  placeholder="B203"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <p className="text-sm text-gray-600">
                {editingSession
                  ? "Soldaki tablodan yeni bir saat seçin."
                  : "Öğretmeni yazarak seçin, soldaki boş saatlere tıklayın. Öğretmeni değiştirip devam edebilirsiniz; hepsi birlikte kaydedilir (Ctrl/⌘ + Enter)."}
              </p>
              {hasEtut && (
                <FilterChip active={showLessons} onClick={() => setShowLessons((v) => !v)}>
                  Ders saatlerini de göster
                </FilterChip>
              )}
              {!editingSession && selectedSlots.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-1.5">
                    {selectedSlots.length} atama hazır
                    {pendingSummary.length > 0 ? ` · ${pendingSummary.join(", ")}` : ""}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs"
                    onClick={() => setSelectedSlots([])}
                  >
                    Seçimleri temizle
                  </Button>
                </div>
              )}
              {editingSession && sessionForm.teacherId && (
                <p className="text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-1.5">
                  Seçili: {DAY_NAMES[parseInt(sessionForm.dayOfWeek, 10) || 1]} · {sessionForm.startTime}
                  –{sessionForm.endTime}
                </p>
              )}
            </div>

            {!sessionForm.teacherId ? (
              <p className="text-sm text-gray-500 py-10 text-center rounded-2xl border border-dashed border-gray-200">
                Öğretmen seçildikten sonra her iki program yan yana açılır
              </p>
            ) : teacherBusyLoading ? (
              <div className="flex justify-center py-10 text-gray-500 gap-2">
                <Loader2 className="h-5 w-5 animate-spin" />
                Program yükleniyor...
              </div>
            ) : slots.length === 0 ? (
              <p className="text-sm text-amber-800 py-6 text-center">
                Tanımlı ders saati yok. Ders saatleri’nden şablon ekleyin.
              </p>
            ) : (
              <div className="grid gap-4 xl:grid-cols-2">
                {/* Sol: öğretmen */}
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2 min-w-0">
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">
                      Öğretmen · {selectedTeacher?.firstName} {selectedTeacher?.lastName}
                    </p>
                    <p className="text-xs text-gray-600">
                      {editingSession
                        ? "Bir hücre seçin"
                        : "Boş hücrelere tıklayın (mevcut seçimler öğretmen değişince korunur)"}
                    </p>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-white bg-white">
                    <table className="w-full table-fixed border-collapse min-w-[520px]">
                      <thead>
                        <tr className="bg-gray-50">
                          <th className="border-b border-r border-gray-200 p-1.5 text-[11px] font-semibold text-gray-700 w-24">
                            Saat
                          </th>
                          {WEEKDAY_INDEXES.map((day) => (
                            <th
                              key={day}
                              className="border-b border-gray-200 p-1.5 text-[11px] font-semibold text-gray-700"
                            >
                              {DAY_SHORT[day]}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {slots.map((slot) => (
                          <tr key={`t-${slot.id}-${slot.startTime}`}>
                            <td
                              className={`border-b border-r border-gray-200 p-1.5 text-[11px] font-medium ${
                                slot.kind === "ETUT"
                                  ? "text-emerald-900 bg-emerald-50/80"
                                  : "text-gray-800 bg-gray-50/80"
                              }`}
                            >
                              <div>{slot.label}</div>
                              <div className="text-[11px] opacity-70 font-normal">
                                {slot.startTime}–{slot.endTime}
                              </div>
                            </td>
                            {WEEKDAY_INDEXES.map((day) => {
                              const occupied = findBusy(day, slot.startTime, slot.endTime)
                              const selected = isSelectedSlot(day, slot.startTime, slot.endTime)
                              const pendingOther = pendingAt(day, slot.startTime, slot.endTime)
                              const groupOcc = groupSessionAt(day, slot.startTime, slot.endTime)
                              if (occupied) {
                                return (
                                  <td
                                    key={`t-${day}-${slot.id}`}
                                    className="border-b border-gray-100 p-1 align-top bg-rose-50"
                                    title={occupied.label}
                                  >
                                    <p className="text-[11px] font-semibold text-rose-800 leading-tight line-clamp-2 px-0.5">
                                      {occupied.label}
                                    </p>
                                    <p className="text-[10px] text-rose-600 px-0.5">Dolu</p>
                                  </td>
                                )
                              }
                              if (!editingSession && groupOcc) {
                                return (
                                  <td
                                    key={`t-${day}-${slot.id}`}
                                    className="border-b border-gray-100 p-1 align-top bg-amber-50"
                                    title="Grupta zaten atama var"
                                  >
                                    <p className="text-[11px] font-semibold text-amber-900 leading-tight line-clamp-2 px-0.5">
                                      Grup dolu
                                    </p>
                                    <p className="text-[10px] text-amber-700 px-0.5">
                                      {groupOcc.teacher.firstName}
                                    </p>
                                  </td>
                                )
                              }
                              if (
                                !editingSession &&
                                pendingOther &&
                                pendingOther.teacherId !== sessionForm.teacherId
                              ) {
                                return (
                                  <td
                                    key={`t-${day}-${slot.id}`}
                                    className="border-b border-gray-100 p-1 cursor-pointer align-top bg-sky-50 hover:bg-sky-100"
                                    title="Başka öğretmen için seçildi — tıklayınca bu öğretmene geçer"
                                    onClick={() => toggleSlotPick(day, slot.startTime, slot.endTime)}
                                  >
                                    <p className="text-[11px] font-semibold text-sky-900 leading-tight line-clamp-2 px-0.5">
                                      {teacherNameById(pendingOther.teacherId)}
                                    </p>
                                    <p className="text-[10px] text-sky-700 px-0.5">Bekliyor</p>
                                  </td>
                                )
                              }
                              return (
                                <td
                                  key={`t-${day}-${slot.id}`}
                                  className={`border-b border-gray-100 p-1 cursor-pointer align-middle transition-colors ${
                                    selected
                                      ? "bg-violet-100 ring-2 ring-inset ring-violet-400"
                                      : "bg-emerald-50/70 hover:bg-emerald-100"
                                  }`}
                                  onClick={() => toggleSlotPick(day, slot.startTime, slot.endTime)}
                                >
                                  <div className="h-9 flex items-center justify-center">
                                    <span
                                      className={`text-[11px] font-medium ${
                                        selected ? "text-violet-800" : "text-emerald-700"
                                      }`}
                                    >
                                      {selected ? "Seçildi" : "Boş"}
                                    </span>
                                  </div>
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Sağ: grup */}
                <div className="rounded-2xl border border-violet-100 bg-violet-50/40 p-3 space-y-2 min-w-0">
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">
                      Grup · {sessionGroup?.name}
                    </p>
                    <p className="text-xs text-gray-600">
                      Kayıtlı atamalar + henüz kaydedilmemiş seçimler
                    </p>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-white bg-white">
                    <table className="w-full table-fixed border-collapse min-w-[520px]">
                      <thead>
                        <tr className="bg-gray-50">
                          <th className="border-b border-r border-gray-200 p-1.5 text-[11px] font-semibold text-gray-700 w-24">
                            Saat
                          </th>
                          {WEEKDAY_INDEXES.map((day) => (
                            <th
                              key={day}
                              className="border-b border-gray-200 p-1.5 text-[11px] font-semibold text-gray-700"
                            >
                              {DAY_SHORT[day]}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {slots.map((slot) => (
                          <tr key={`g-${slot.id}-${slot.startTime}`}>
                            <td
                              className={`border-b border-r border-gray-200 p-1.5 text-[11px] font-medium ${
                                slot.kind === "ETUT"
                                  ? "text-emerald-900 bg-emerald-50/80"
                                  : "text-gray-800 bg-gray-50/80"
                              }`}
                            >
                              <div>{slot.label}</div>
                              <div className="text-[11px] opacity-70 font-normal">
                                {slot.startTime}–{slot.endTime}
                              </div>
                            </td>
                            {WEEKDAY_INDEXES.map((day) => {
                              const sess = groupSessionAt(day, slot.startTime, slot.endTime)
                              const pending = pendingAt(day, slot.startTime, slot.endTime)
                              const isEditingHere = editingSession && sess?.id === editingSession.id
                              if (sess) {
                                return (
                                  <td
                                    key={`g-${day}-${slot.id}`}
                                    className={`border-b border-gray-100 p-1 align-top ${
                                      isEditingHere
                                        ? "bg-violet-100 ring-2 ring-inset ring-violet-400"
                                        : "bg-violet-50"
                                    }`}
                                    title={`${sess.teacher.firstName} ${sess.teacher.lastName} · ${sess.topic}`}
                                  >
                                    <p className="text-[11px] font-semibold text-violet-900 leading-tight line-clamp-2 px-0.5">
                                      {sess.teacher.firstName} {sess.teacher.lastName}
                                    </p>
                                    <p className="text-[10px] text-violet-700 line-clamp-1 px-0.5">
                                      {sess.topic || "Konu yok"}
                                    </p>
                                  </td>
                                )
                              }
                              if (pending) {
                                return (
                                  <td
                                    key={`g-${day}-${slot.id}`}
                                    className="border-b border-gray-100 p-1 align-top bg-sky-50 ring-1 ring-inset ring-sky-300"
                                    title={`Bekleyen: ${teacherNameById(pending.teacherId)} · ${pending.topic}`}
                                  >
                                    <p className="text-[11px] font-semibold text-sky-900 leading-tight line-clamp-2 px-0.5">
                                      {teacherNameById(pending.teacherId)}
                                    </p>
                                    <p className="text-[10px] text-sky-700 line-clamp-1 px-0.5">
                                      {pending.topic || sessionForm.topic || "Konu yok"} · bekliyor
                                    </p>
                                  </td>
                                )
                              }
                              return (
                                <td
                                  key={`g-${day}-${slot.id}`}
                                  className="border-b border-gray-100 p-1 align-middle bg-gray-50/50"
                                >
                                  <div className="h-9 flex items-center justify-center">
                                    <span className="text-[11px] text-gray-300">—</span>
                                  </div>
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="sticky bottom-0 border-t bg-white px-6 py-4 flex flex-col sm:flex-row gap-3">
            <p className="text-xs text-gray-500 sm:flex-1 self-center">
              {editingSession
                ? "Soldaki tablodan yeni saat seçebilirsiniz; sağdaki tabloda grubun diğer atamalarını görün."
                : "Farklı öğretmenlerle haftanın etütlerini biriktirip tek Kaydet ile yazabilirsiniz."}
            </p>
            <Button
              variant="outline"
              className="sm:w-28"
              onClick={closeSessionModal}
              disabled={busy}
            >
              İptal
            </Button>
            <Button className="sm:w-40" onClick={() => void saveSession()} disabled={busy}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : editingSession ? (
                "Güncelle"
              ) : selectedSlots.length > 1 ? (
                `${selectedSlots.length} atama kaydet`
              ) : (
                "Ata"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {historyOpen && <StudyTopicHistory onClose={() => onHistoryOpenChange(false)} />}

      {weeklyOpen && <StudentWeeklyEtutDialog onClose={() => setWeeklyOpen(false)} />}

      <Dialog open={exportOpen} onOpenChange={(open) => boardDay === null && !exporting && setExportOpen(open)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>ÖÇG Excel</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Günü seçin; o günün ÖÇG&apos;leri öğretmen, derslik ve öğrenci listesiyle Excel olarak iner.
          </p>
          <div className="grid gap-2">
            {[...WEEKDAY_INDEXES, 6, 7].map((day) => (
              <Button
                key={day}
                type="button"
                variant="outline"
                className="justify-between"
                disabled={boardDay !== null || exporting}
                onClick={() => void downloadDailyBoard(day)}
              >
                {DAY_NAMES[day % 7]}
                {boardDay === day ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              className="justify-between text-muted-foreground"
              disabled={boardDay !== null || exporting}
              onClick={() => void exportExcel()}
            >
              {view === "groups" && filtered ? `Filtrelenmiş ${visibleGroups.length} grup (liste)` : "Tüm gruplar (liste)"}
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function StepTitle({ n, title, hint }: { n: number; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-xs font-bold text-white">
        {n}
      </span>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        {hint ? <p className="mt-0.5 text-xs text-gray-500">{hint}</p> : null}
      </div>
    </div>
  )
}

const CARD_SESSION_LIMIT = 4

function StudyGroupCard({
  group,
  students,
  busy,
  onEdit,
  onRemove,
  onAssign,
  onEditSession,
  onRemoveSession,
  onStudentsChanged,
}: {
  group: StudyGroup
  students: Student[]
  busy: boolean
  onEdit: () => void
  onRemove: () => void
  onAssign: () => void
  onEditSession: (sess: StudySession) => void
  onRemoveSession: (id: string) => void
  onStudentsChanged: () => Promise<void>
}) {
  const [showAll, setShowAll] = useState(false)
  const sessions = useMemo(
    () =>
      [...group.sessions].sort(
        (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
      ),
    [group.sessions]
  )
  const shown = showAll ? sessions : sessions.slice(0, CARD_SESSION_LIMIT)
  const hidden = sessions.length - shown.length
  const studentCount = group.students.length

  return (
    <article className="flex flex-col rounded-2xl border border-gray-200 bg-white shadow-sm transition hover:border-violet-200 hover:shadow">
      {/* Başlık */}
      <header className="flex items-start gap-2 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold text-gray-900" title={group.name}>
            {group.name}
          </h3>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-medium">
            <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-violet-700">
              {formatClubGradeLevels(group.gradeLevels)}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${
                studentCount ? "bg-gray-100 text-gray-700" : "bg-amber-50 text-amber-700"
              }`}
            >
              <Users className="h-3 w-3" />
              {studentCount ? `${studentCount} öğrenci` : "Öğrenci yok"}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${
                sessions.length ? "bg-gray-100 text-gray-700" : "bg-amber-50 text-amber-700"
              }`}
            >
              <CalendarDays className="h-3 w-3" />
              {sessions.length ? `Haftada ${sessions.length} etüt` : "Programsız"}
            </span>
          </div>
        </div>
        <div className="-mr-1 -mt-1 flex shrink-0">
          <button
            type="button"
            title="Grubu ve öğrencileri düzenle"
            aria-label={`${group.name} grubunu düzenle`}
            onClick={onEdit}
            className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Grubu sil"
            aria-label={`${group.name} grubunu sil`}
            disabled={busy}
            onClick={onRemove}
            className="rounded-lg p-2 text-gray-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Haftalık program */}
      <div className="mt-3 flex-1 px-4">
        {sessions.length === 0 ? (
          <button
            type="button"
            onClick={onAssign}
            className="flex w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-gray-300 px-3 py-5 text-xs text-gray-500 hover:border-violet-300 hover:bg-violet-50/50 hover:text-violet-700"
          >
            <CalendarPlus className="h-5 w-5" />
            Henüz etüt atanmadı
          </button>
        ) : (
          <>
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-100">
              {shown.map((sess, i) => {
                const firstOfDay = i === 0 || shown[i - 1].dayOfWeek !== sess.dayOfWeek
                return (
                  <li key={sess.id} className="group/row relative flex items-stretch hover:bg-violet-50/60">
                    <button
                      type="button"
                      title="Atamayı düzenle"
                      onClick={() => onEditSession(sess)}
                      className="flex min-w-0 flex-1 items-start gap-3 px-3 py-2 text-left"
                    >
                      <span className="w-[4.25rem] shrink-0">
                        <span
                          className={`block text-xs font-semibold ${
                            firstOfDay ? "text-violet-800" : "text-transparent"
                          }`}
                          aria-hidden={!firstOfDay}
                        >
                          {DAY_SHORT[sess.dayOfWeek]}
                        </span>
                        <span className="flex items-center gap-1 text-[11px] tabular-nums text-gray-500">
                          <Clock className="h-3 w-3" />
                          {sess.startTime}
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-gray-900" title={sess.topic}>
                          {sess.topic || "Konu belirtilmedi"}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-gray-500">
                          <span className="truncate">
                            {sess.teacher.firstName} {sess.teacher.lastName}
                          </span>
                          {sess.room ? (
                            <>
                              <MapPin className="ml-1 h-3 w-3 shrink-0" />
                              <span className="truncate">{sess.room}</span>
                            </>
                          ) : null}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      title="Atamayı sil"
                      aria-label={`${DAY_NAMES[sess.dayOfWeek]} ${sess.startTime} atamasını sil`}
                      disabled={busy}
                      onClick={() => onRemoveSession(sess.id)}
                      className="shrink-0 px-2.5 text-gray-300 hover:bg-rose-50 hover:text-rose-600 focus-visible:text-rose-600 disabled:opacity-50 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-visible:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                )
              })}
            </ul>
            {sessions.length > CARD_SESSION_LIMIT && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-violet-700 hover:underline"
              >
                <ChevronDown className={`h-3.5 w-3.5 transition ${showAll ? "rotate-180" : ""}`} />
                {showAll ? "Daha az göster" : `${hidden} etüt daha`}
              </button>
            )}
          </>
        )}
      </div>

      {/* Öğrenciler */}
      <div className="mt-3 border-t border-gray-100 px-4 pt-1">
        <StudyGroupStudents
          groupId={group.id}
          gradeLevels={effectiveClubGradeLevels(group.gradeLevels)}
          members={group.students.map((m) => m.student)}
          students={students}
          onChanged={onStudentsChanged}
        />
      </div>

      <div className="px-4 pb-4 pt-3">
        <Button size="sm" variant="outline" className="w-full" onClick={onAssign}>
          <CalendarPlus className="h-3.5 w-3.5" />
          Program ata
        </Button>
      </div>
    </article>
  )
}
