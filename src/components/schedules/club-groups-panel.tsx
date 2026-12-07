"use client"
import { notify } from "@/lib/notify"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  CalendarDays,
  CalendarPlus,
  Combine,
  Download,
  MonitorPlay,
  Copy,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  Search,
  Split,
  Trash2,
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
import { getAuthHeaders } from "@/components/hr/hr-utils"
import { staffAuthHeaders } from "@/lib/permissions/client"
import { DAY_NAMES, WEEKDAY_INDEXES } from "@/lib/schedules/lesson-slots"
import { hasTimeConflict } from "@/lib/schedules/time-conflict"
import { ClubSchedulesPanel } from "@/components/schedules/club-schedules-panel"
import {
  EmptyState,
  FilterChip,
  LoadingState,
  SearchField,
  Segmented,
  TeacherPicker,
  normalizeSearch,
} from "@/components/schedules/schedule-ui"
import { ClubScheduleRosterDialog } from "@/components/schedules/club-schedule-roster-dialog"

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

type ClubOption = {
  id: string
  name: string
  capacity: number
  instructorId?: string | null
  _count: { selections: number }
  selections: Array<{ student: Student }>
}

type ClubGroupSchedule = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
  instructorId?: string | null
  instructor?: Teacher | null
  exclusions?: Array<{
    studentId: string
    student: { firstName: string; lastName: string }
  }>
}

type ClubGroup = {
  id: string
  name: string
  notes: string | null
  clubId: string
  club: {
    id: string
    name: string
    capacity: number
    instructorId?: string | null
    instructor: Teacher | null
  }
  students: Array<{ student: Student }>
  schedules: ClubGroupSchedule[]
}

function groupInstructorLabel(g: ClubGroup): string {
  const fromSchedules = g.schedules
    .map((s) => s.instructor)
    .filter((t): t is Teacher => !!t)
  const unique = new Map(fromSchedules.map((t) => [t.id, t]))
  if (unique.size > 0) {
    return [...unique.values()]
      .map((t) => `${t.firstName} ${t.lastName}`.trim())
      .join(" · ")
  }
  if (g.club.instructor) {
    return `${g.club.instructor.firstName} ${g.club.instructor.lastName}`.trim()
  }
  return ""
}

function preferredGroupTeacherId(g: ClubGroup): string {
  const fromSchedule = g.schedules.find((s) => s.instructorId || s.instructor?.id)
  return (
    fromSchedule?.instructorId ||
    fromSchedule?.instructor?.id ||
    g.club.instructorId ||
    g.club.instructor?.id ||
    ""
  )
}

type GroupForm = {
  clubId: string
  name: string
  notes: string
  studentIds: string[]
}

type SessionForm = {
  teacherId: string
  dayOfWeek: string
  startTime: string
  endTime: string
  room: string
}

type EtutSlot = {
  label: string
  startTime: string
  endTime: string
}

type BusyBlock = {
  dayOfWeek: number
  startTime: string
  endTime: string
  label: string
}

type SlotPick = {
  dayOfWeek: number
  startTime: string
  endTime: string
}

function slotPickKey(s: SlotPick) {
  return `${s.dayOfWeek}|${s.startTime}|${s.endTime}`
}

function emptyForm(): GroupForm {
  return { clubId: "", name: "", notes: "", studentIds: [] }
}

function emptySessionForm(): SessionForm {
  return {
    teacherId: "",
    dayOfWeek: "1",
    startTime: "",
    endTime: "",
    room: "",
  }
}

type Props = {
  refreshKey?: number
}

export function ClubGroupsPanel({ refreshKey = 0 }: Props = {}) {
  const [view, setView] = useState<"groups" | "week">("groups")
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "noSchedule" | "noTeacher" | "noStudents">("all")
  const [weekKey, setWeekKey] = useState(0)
  const loadedOnce = useRef(false)
  const [groups, setGroups] = useState<ClubGroup[]>([])
  const [clubs, setClubs] = useState<ClubOption[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [etutSlots, setEtutSlots] = useState<EtutSlot[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ClubGroup | null>(null)
  const [form, setForm] = useState<GroupForm>(emptyForm())
  const [studentSearch, setStudentSearch] = useState("")
  const [showSelectedOnly, setShowSelectedOnly] = useState(false)
  const [copiedStudents, setCopiedStudents] = useState(false)
  const [error, setError] = useState("")
  const [rosterId, setRosterId] = useState<string | null>(null)
  const [splitOpen, setSplitOpen] = useState(false)
  const [splitSource, setSplitSource] = useState<ClubGroup | null>(null)
  const [splitNewName, setSplitNewName] = useState("")
  const [splitRenameSource, setSplitRenameSource] = useState("")
  const [splitMoveIds, setSplitMoveIds] = useState<string[]>([])
  const [splitSearch, setSplitSearch] = useState("")

  const [sessionModalOpen, setSessionModalOpen] = useState(false)
  const [sessionGroup, setSessionGroup] = useState<ClubGroup | null>(null)
  const [editingSchedule, setEditingSchedule] = useState<ClubGroupSchedule | null>(null)
  const [sessionForm, setSessionForm] = useState<SessionForm>(emptySessionForm)
  const [selectedSlots, setSelectedSlots] = useState<SlotPick[]>([])
  const [teacherBusy, setTeacherBusy] = useState<BusyBlock[]>([])
  const [teacherBusyLoading, setTeacherBusyLoading] = useState(false)

  const load = useCallback(async () => {
    // Kayıt sonrası yenilemede liste yerinde kalsın
    if (!loadedOnce.current) setLoading(true)
    setError("")
    try {
      const [groupsRes, teachersRes, clubsSchedRes] = await Promise.all([
        fetch("/api/club-groups", { cache: "no-store" }),
        fetch("/api/staff/pickers?type=teachers-and-counselors", { headers: getAuthHeaders() }),
        fetch("/api/schedules/clubs", { cache: "no-store" }),
      ])
      const data = await groupsRes.json().catch(() => ({}))
      if (!groupsRes.ok) throw new Error(data.error || "Gruplar alınamadı")
      setGroups(Array.isArray(data.groups) ? data.groups : [])
      setClubs(Array.isArray(data.clubs) ? data.clubs : [])
      loadedOnce.current = true
      setWeekKey((n) => n + 1)

      const tData = teachersRes.ok ? await teachersRes.json() : { staff: [] }
      setTeachers(Array.isArray(tData.staff) ? tData.staff : [])

      const schedData = clubsSchedRes.ok ? await clubsSchedRes.json() : {}
      setEtutSlots(Array.isArray(schedData.etutSlots) ? schedData.etutSlots : [])
    } catch (e) {
      if (!loadedOnce.current) {
        setGroups([])
        setClubs([])
      }
      setError(e instanceof Error ? e.message : "Yüklenemedi")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  /** Günlük kulüp panosu (giriş ekranı için): gün seçilir, Excel indirilir */
  const [boardOpen, setBoardOpen] = useState(false)
  const [boardDay, setBoardDay] = useState<number | null>(null)
  const downloadDailyBoard = async (day: number) => {
    setBoardDay(day)
    try {
      const res = await fetch(`/api/schedules/clubs/daily-board?day=${day}`, {
        headers: staffAuthHeaders(),
        cache: "no-store",
      })
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        notify(json.error || "Kulüp panosu indirilemedi")
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${DAY_NAMES[day % 7]} Kulüp Programı.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setBoardOpen(false)
    } finally {
      setBoardDay(null)
    }
  }

  /** Kulüp Yönetimi'ndeki kulüpleri (üyeler, öğretmen, haftalık program) gruplara aktarır */
  const [importing, setImporting] = useState(false)
  const importFromClubs = async () => {
    if (
      !confirm(
        "Kulüp Yönetimi'ndeki kulüpler öğrencileri, öğretmenleri ve haftalık programlarıyla buraya aktarılacak.\n\n" +
          "Zaten burada grubu olan kulüplere dokunulmaz. Devam edilsin mi?"
      )
    ) {
      return
    }
    setImporting(true)
    try {
      const res = await fetch("/api/club-groups/import-from-clubs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "Kulüpler aktarılamadı")
        return
      }
      notify((data as { message?: string }).message || "Kulüpler aktarıldı")
      await load()
    } finally {
      setImporting(false)
    }
  }

  const loadTeacherBusy = useCallback(
    async (teacherId: string, excludeScheduleId?: string) => {
      if (!teacherId) {
        setTeacherBusy([])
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
          })
        }
        for (const sess of Array.isArray(sessionData.sessions) ? sessionData.sessions : []) {
          blocks.push({
            dayOfWeek: sess.dayOfWeek,
            startTime: sess.startTime,
            endTime: sess.endTime,
            label: `ÖÇG: ${sess.studyGroup?.name ?? sess.topic ?? ""}`,
          })
        }
        for (const c of Array.isArray(clubData.schedules) ? clubData.schedules : []) {
          if (excludeScheduleId && c.id === excludeScheduleId) continue
          const rowInstructor =
            c.instructorId || c.instructor?.id || c.club?.instructorId || c.club?.instructor?.id
          if (rowInstructor !== teacherId) continue
          blocks.push({
            dayOfWeek: c.dayOfWeek,
            startTime: c.startTime,
            endTime: c.endTime,
            label: `Kulüp: ${c.clubGroup?.name ? `${c.club?.name} · ${c.clubGroup.name}` : c.club?.name ?? ""}`,
          })
        }
        setTeacherBusy(blocks)
      } catch {
        setTeacherBusy([])
      } finally {
        setTeacherBusyLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    if (!sessionModalOpen) return
    void loadTeacherBusy(sessionForm.teacherId, editingSchedule?.id)
  }, [sessionModalOpen, sessionForm.teacherId, editingSchedule?.id, loadTeacherBusy])

  const selectedClub = useMemo(
    () => clubs.find((c) => c.id === form.clubId) || null,
    [clubs, form.clubId]
  )

  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.id === sessionForm.teacherId) || null,
    [teachers, sessionForm.teacherId]
  )

  const poolStudents = useMemo(() => {
    const list = selectedClub?.selections.map((s) => s.student) ?? []
    return [...list].sort((a, b) =>
      `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "tr")
    )
  }, [selectedClub])

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLocaleLowerCase("tr")
    return poolStudents.filter((s) => {
      if (showSelectedOnly && !form.studentIds.includes(s.id)) return false
      if (!q) return true
      const hay = `${s.firstName} ${s.lastName} ${s.tcNumber} ${s.grade}`.toLocaleLowerCase("tr")
      return hay.includes(q)
    })
  }, [poolStudents, studentSearch, showSelectedOnly, form.studentIds])

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm())
    setStudentSearch("")
    setShowSelectedOnly(false)
    setCopiedStudents(false)
    setModalOpen(true)
  }

  const openEdit = (group: ClubGroup) => {
    setEditing(group)
    setForm({
      clubId: group.clubId,
      name: group.name,
      notes: group.notes || "",
      studentIds: group.students.map((m) => m.student.id),
    })
    setStudentSearch("")
    setShowSelectedOnly(false)
    setCopiedStudents(false)
    setModalOpen(true)
  }

  const openCreateSession = (group: ClubGroup) => {
    setSessionGroup(group)
    setEditingSchedule(null)
    setSessionForm({
      ...emptySessionForm(),
      teacherId: preferredGroupTeacherId(group),
    })
    setSelectedSlots([])
    setTeacherBusy([])
    setSessionModalOpen(true)
  }

  const openSplit = (group: ClubGroup) => {
    if (group.students.length < 2) {
      notify("Grubu bölmek için en az 2 öğrenci olmalı.")
      return
    }
    const sorted = [...group.students].sort((a, b) =>
      `${a.student.lastName} ${a.student.firstName}`.localeCompare(
        `${b.student.lastName} ${b.student.firstName}`,
        "tr"
      )
    )
    const half = Math.floor(sorted.length / 2)
    const moveIds = sorted.slice(half).map((m) => m.student.id)
    const base = group.name.replace(/\s*[-–]\s*[AB]$/i, "").trim() || group.name
    setSplitSource(group)
    setSplitRenameSource(`${base} - A`)
    setSplitNewName(`${base} - B`)
    setSplitMoveIds(moveIds)
    setSplitSearch("")
    setSplitOpen(true)
  }

  /** Aynı kulüpte A/B eşini bul (birleştirme için) */
  const findAbSibling = useCallback(
    (group: ClubGroup): ClubGroup | null => {
      const isA = /\s*[-–]\s*A\s*$/i.test(group.name)
      const isB = /\s*[-–]\s*B\s*$/i.test(group.name)
      if (!isA && !isB) return null
      const base = group.name.replace(/\s*[-–]\s*[AB]\s*$/i, "").trim()
      const wantSuffix = isA ? "B" : "A"
      return (
        groups.find((other) => {
          if (other.id === group.id || other.clubId !== group.clubId) return false
          if (!new RegExp(`\\s*[-–]\\s*${wantSuffix}\\s*$`, "i").test(other.name)) {
            return false
          }
          const otherBase = other.name.replace(/\s*[-–]\s*[AB]\s*$/i, "").trim()
          return otherBase.localeCompare(base, "tr", { sensitivity: "base" }) === 0
        }) ?? null
      )
    },
    [groups]
  )

  const mergeWithSibling = async (group: ClubGroup) => {
    const sibling = findAbSibling(group)
    if (!sibling) {
      notify("Bu grubun A/B eşi bulunamadı.")
      return
    }
    // Salı programı olanı hedef tut (yoksa tıklanan grup hedef)
    const groupHasTue = group.schedules.some((s) => s.dayOfWeek === 2)
    const siblingHasTue = sibling.schedules.some((s) => s.dayOfWeek === 2)
    const target = siblingHasTue && !groupHasTue ? sibling : group
    const source = target.id === group.id ? sibling : group
    const mergedName = group.name.replace(/\s*[-–]\s*[AB]\s*$/i, "").trim()

    if (
      !confirm(
        `“${source.name}” → “${target.name}” ile birleştirilsin mi?\n` +
          `Son isim: ${mergedName}\n` +
          `Program: yalnızca Salı etütleri kalacak.`
      )
    ) {
      return
    }

    setBusy(true)
    try {
      const res = await fetch("/api/club-groups/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceGroupId: source.id,
          targetGroupId: target.id,
          mergedName,
          keepSchedulesFrom: "tuesday",
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "Birleştirilemedi")
        return
      }
      notify((data as { message?: string }).message || "Gruplar birleştirildi")
      await load()
    } finally {
      setBusy(false)
    }
  }

  const toggleSplitStudent = (id: string) => {
    setSplitMoveIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const saveSplit = async () => {
    if (!splitSource) return
    if (!splitNewName.trim()) {
      notify("Yeni grup adı zorunludur.")
      return
    }
    if (splitMoveIds.length === 0) {
      notify("Yeni gruba taşınacak en az bir öğrenci seçiniz.")
      return
    }
    if (splitMoveIds.length >= splitSource.students.length) {
      notify("Mevcut grupta en az bir öğrenci kalmalı.")
      return
    }
    setBusy(true)
    try {
      const res = await fetch(`/api/club-groups/${splitSource.id}/split`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newName: splitNewName.trim(),
          renameSourceTo: splitRenameSource.trim() || undefined,
          moveStudentIds: splitMoveIds,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify(data.error || "Grup bölünemedi")
        return
      }
      setSplitOpen(false)
      setSplitSource(null)
      await load()
      if (data.message) {
        // soft info via alert is ok for this workflow
        notify(data.message)
      }
    } finally {
      setBusy(false)
    }
  }

  const groupsByClubCount = useMemo(() => {
    const map = new Map<string, number>()
    for (const g of groups) {
      map.set(g.clubId, (map.get(g.clubId) ?? 0) + 1)
    }
    return map
  }, [groups])

  const splitFilteredStudents = useMemo(() => {
    if (!splitSource) return []
    const q = splitSearch.trim().toLocaleLowerCase("tr")
    return [...splitSource.students]
      .sort((a, b) =>
        `${a.student.lastName} ${a.student.firstName}`.localeCompare(
          `${b.student.lastName} ${b.student.firstName}`,
          "tr"
        )
      )
      .filter((m) => {
        if (!q) return true
        const hay = `${m.student.firstName} ${m.student.lastName} ${m.student.grade}`.toLocaleLowerCase(
          "tr"
        )
        return hay.includes(q)
      })
  }, [splitSource, splitSearch])

  /** Aynı kulübün diğer gruplarında olan öğrenciler → grup adı */
  const siblingGroupByStudent = useMemo(() => {
    const map = new Map<string, string>()
    if (!form.clubId) return map
    for (const g of groups) {
      if (g.clubId !== form.clubId) continue
      if (editing && g.id === editing.id) continue
      for (const m of g.students) {
        map.set(m.student.id, g.name)
      }
    }
    return map
  }, [groups, form.clubId, editing])

  const openEditSession = (group: ClubGroup, schedule: ClubGroupSchedule) => {
    setSessionGroup(group)
    setEditingSchedule(schedule)
    setSelectedSlots([])
    setSessionForm({
      teacherId:
        schedule.instructorId ||
        schedule.instructor?.id ||
        preferredGroupTeacherId(group),
      dayOfWeek: String(schedule.dayOfWeek),
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      room: schedule.room || "",
    })
    setSessionModalOpen(true)
  }

  const toggleStudent = (id: string) => {
    setForm((prev) => ({
      ...prev,
      studentIds: prev.studentIds.includes(id)
        ? prev.studentIds.filter((x) => x !== id)
        : [...prev.studentIds, id],
    }))
  }

  const selectAllVisible = () => {
    setForm((prev) => ({
      ...prev,
      studentIds: [...new Set([...prev.studentIds, ...filteredStudents.map((s) => s.id)])],
    }))
  }

  const clearStudents = () => {
    setForm((prev) => ({ ...prev, studentIds: [] }))
  }

  const copySelectedStudents = async () => {
    const selected = poolStudents
      .filter((s) => form.studentIds.includes(s.id))
      .sort((a, b) =>
        `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "tr")
      )
    if (selected.length === 0) return
    const text = selected.map((s) => `${s.firstName} ${s.lastName}`.trim()).join("\n")
    try {
      await navigator.clipboard.writeText(text)
      setCopiedStudents(true)
      window.setTimeout(() => setCopiedStudents(false), 1500)
    } catch {
      notify("Kopyalanamadı. Tarayıcı panoya erişim izni vermedi.")
    }
  }

  const findBusy = (day: number, start: string, end: string) =>
    teacherBusy.find((b) => b.dayOfWeek === day && hasTimeConflict(b.startTime, b.endTime, start, end))

  const isSelectedSlot = (day: number, start: string, end: string) => {
    if (editingSchedule) {
      return (
        sessionForm.dayOfWeek === String(day) &&
        sessionForm.startTime === start &&
        sessionForm.endTime === end
      )
    }
    return selectedSlots.some(
      (s) => s.dayOfWeek === day && s.startTime === start && s.endTime === end
    )
  }

  const toggleSlotPick = (day: number, start: string, end: string) => {
    if (editingSchedule) {
      setSessionForm((prev) => ({
        ...prev,
        dayOfWeek: String(day),
        startTime: start,
        endTime: end,
      }))
      return
    }
    const pick: SlotPick = { dayOfWeek: day, startTime: start, endTime: end }
    const key = slotPickKey(pick)
    setSelectedSlots((prev) => {
      if (prev.some((s) => slotPickKey(s) === key)) {
        return prev.filter((s) => slotPickKey(s) !== key)
      }
      return [...prev, pick].sort(
        (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
      )
    })
  }

  const save = async () => {
    if (!form.clubId) {
      notify("Kulüp seçiniz.")
      return
    }
    if (!form.name.trim()) {
      notify("Grup adı zorunludur.")
      return
    }
    setBusy(true)
    try {
      const url = editing ? `/api/club-groups/${editing.id}` : "/api/club-groups"
      const method = editing ? "PUT" : "POST"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clubId: form.clubId,
          name: form.name.trim(),
          notes: form.notes.trim() || null,
          studentIds: form.studentIds,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "Kayıt başarısız")
        return
      }
      setModalOpen(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const saveSession = async () => {
    if (!sessionGroup) return

    const slotsToSave: SlotPick[] = editingSchedule
      ? [
          {
            dayOfWeek: parseInt(sessionForm.dayOfWeek, 10),
            startTime: sessionForm.startTime,
            endTime: sessionForm.endTime,
          },
        ]
      : selectedSlots

    if (slotsToSave.length === 0 || !slotsToSave[0].startTime || !slotsToSave[0].endTime) {
      notify("En az bir etüt saati seçiniz.")
      return
    }

    const instructorId = sessionForm.teacherId.trim() || null

    setBusy(true)
    try {
      if (editingSchedule) {
        const res = await fetch(`/api/schedules/clubs/${editingSchedule.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clubGroupId: sessionGroup.id,
            dayOfWeek: slotsToSave[0].dayOfWeek,
            startTime: slotsToSave[0].startTime,
            endTime: slotsToSave[0].endTime,
            room: sessionForm.room.trim() || null,
            instructorId,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          notify((data as { error?: string }).error || "Atama kaydedilemedi")
          return
        }
      } else {
        const errors: string[] = []
        let okCount = 0
        for (const slot of slotsToSave) {
          const res = await fetch("/api/schedules/clubs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clubGroupId: sessionGroup.id,
              dayOfWeek: slot.dayOfWeek,
              startTime: slot.startTime,
              endTime: slot.endTime,
              room: sessionForm.room.trim() || null,
              instructorId,
            }),
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) {
            errors.push(
              `${DAY_NAMES[slot.dayOfWeek]} ${slot.startTime}: ${(data as { error?: string }).error || "hata"}`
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
          if (okCount === 0) return
        }
      }
      setSessionModalOpen(false)
      setSelectedSlots([])
      await load()
    } finally {
      setBusy(false)
    }
  }

  const remove = async (group: ClubGroup) => {
    if (!confirm(`"${group.name}" grubunu silmek istiyor musunuz?`)) return
    setBusy(true)
    try {
      const res = await fetch(`/api/club-groups/${group.id}`, { method: "DELETE" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "Silinemedi")
        return
      }
      await load()
    } finally {
      setBusy(false)
    }
  }

  const removeSchedule = async (id: string) => {
    if (!confirm("Bu etüt atamasını kaldırmak istiyor musunuz?")) return
    setBusy(true)
    try {
      const res = await fetch(`/api/schedules/clubs/${id}`, { method: "DELETE" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notify((data as { error?: string }).error || "Silinemedi")
        return
      }
      await load()
    } finally {
      setBusy(false)
    }
  }

  const closeSessionModal = () => {
    if (
      selectedSlots.length > 0 &&
      !confirm(`${selectedSlots.length} kaydedilmemiş seçim var. Kapatılsın mı?`)
    ) {
      return
    }
    setSelectedSlots([])
    setSessionModalOpen(false)
  }

  const matchesStatus = (g: ClubGroup, status: typeof statusFilter) => {
    if (status === "noSchedule") return g.schedules.length === 0
    if (status === "noStudents") return g.students.length === 0
    if (status === "noTeacher") {
      return g.schedules.length > 0
        ? g.schedules.some((s) => !s.instructorId && !s.instructor && !g.club.instructor)
        : !g.club.instructor
    }
    return true
  }

  const q = normalizeSearch(search)
  // Kontenjan kulüp düzeyinde: kulübün tüm gruplarındaki öğrenciler toplanır
  const clubFill = new Map<string, { students: number; groups: number }>()
  for (const g of groups) {
    const cur = clubFill.get(g.clubId) ?? { students: 0, groups: 0 }
    cur.students += g.students.length
    cur.groups += 1
    clubFill.set(g.clubId, cur)
  }

  const visibleGroups = groups
    .filter((g) => {
      if (!matchesStatus(g, statusFilter)) return false
      if (!q) return true
      return [
        g.name,
        g.club.name,
        groupInstructorLabel(g),
        ...g.students.map((m) => `${m.student.firstName} ${m.student.lastName}`),
      ]
        .join(" ")
        .toLocaleLowerCase("tr-TR")
        .includes(q)
    })
    .sort(
      (a, b) =>
        a.club.name.localeCompare(b.club.name, "tr") ||
        a.name.localeCompare(b.name, "tr", { numeric: true })
    )

  if (loading) return <LoadingState />

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label="Kulüp görünümü"
            value={view}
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
                count: groups.reduce((n, g) => n + g.schedules.length, 0),
              },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setBoardOpen(true)}
              title="Seçilen günün kulüp, öğretmen, derslik ve öğrenci listesini Excel olarak indir"
            >
              <MonitorPlay className="h-4 w-4" />
              Günlük Pano İndir
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void importFromClubs()}
              disabled={importing}
              title="Kulüp Yönetimi'ndeki kulüpleri öğrencileri, öğretmenleri ve programlarıyla aktar"
            >
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Kulüpleri Çek
            </Button>
            <Button type="button" size="sm" onClick={openCreate}>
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
              placeholder="Kulüp, grup, öğrenci veya öğretmen ara"
              className="w-full sm:w-80"
            />
            {(
              [
                ["noSchedule", "Programsız"],
                ["noTeacher", "Öğretmensiz"],
                ["noStudents", "Öğrencisiz"],
              ] as const
            ).map(([id, label]) => (
              <FilterChip
                key={id}
                active={statusFilter === id}
                onClick={() => setStatusFilter((v) => (v === id ? "all" : id))}
              >
                {label} {groups.filter((g) => matchesStatus(g, id)).length}
              </FilterChip>
            ))}
          </div>
        )}
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}

      {view === "week" ? (
        <div className="rounded-2xl bg-white p-3 shadow-sm sm:p-4">
          <ClubSchedulesPanel refreshKey={weekKey} onRosterChanged={() => void load()} />
        </div>
      ) : groups.length === 0 ? (
        error ? null : <EmptyState title="Henüz kulüp grubu yok" hint="Kulüp Yönetimi’ndeki kulüpleri “Kulüpleri Çek” ile aktarabilir ya da “Yeni grup” ile tek tek ekleyebilirsiniz." />
      ) : visibleGroups.length === 0 ? (
        <EmptyState
          title="Filtrelere uyan grup yok"
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSearch("")
                setStatusFilter("all")
              }}
            >
              Filtreleri temizle
            </Button>
          }
        />
      ) : (
        <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleGroups.map((g) => (
            <article key={g.id} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="break-words text-base font-semibold text-gray-900">{g.name}</h3>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {g.name !== g.club.name ? `${g.club.name} · ` : ""}
                    {groupInstructorLabel(g) || <span className="text-amber-700">Öğretmen atanmadı</span>}
                    {(groupsByClubCount.get(g.clubId) ?? 0) > 1
                      ? ` · kulüpte ${groupsByClubCount.get(g.clubId)} grup`
                      : ""}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0"
                    title="Grubu ve öğrencileri düzenle"
                    aria-label={`${g.name} grubunu düzenle`}
                    onClick={() => openEdit(g)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0 text-rose-600"
                    title="Grubu sil"
                    aria-label={`${g.name} grubunu sil`}
                    disabled={busy}
                    onClick={() => void remove(g)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {(() => {
                const capacity = g.club.capacity
                if (!capacity || capacity <= 0) return null
                const fill = clubFill.get(g.clubId) ?? { students: g.students.length, groups: 1 }
                const used = fill.students
                const over = used > capacity
                const full = used === capacity
                const tone = over
                  ? { bar: "bg-rose-500", text: "text-rose-700", label: `${used - capacity} kişi fazla` }
                  : full
                    ? { bar: "bg-emerald-500", text: "text-emerald-700", label: "Dolu" }
                    : { bar: "bg-sky-500", text: "text-sky-700", label: `${capacity - used} boş yer` }
                return (
                  <div
                    className="mt-2"
                    title={
                      fill.groups > 1
                        ? `Kulübün ${fill.groups} grubundaki toplam öğrenci / kulüp kontenjanı`
                        : "Gruptaki öğrenci / kulüp kontenjanı"
                    }
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-gray-700">
                        Kontenjan {used}/{capacity}
                        {fill.groups > 1 ? <span className="font-normal text-gray-400"> · {fill.groups} grup</span> : null}
                      </span>
                      <span className={`font-semibold ${tone.text}`}>{tone.label}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className={`h-full rounded-full ${tone.bar}`}
                        style={{ width: `${Math.min(100, Math.round((used / capacity) * 100))}%` }}
                      />
                    </div>
                  </div>
                )
              })()}

              {g.students.length > 0 ? (
                <details className="mt-2 text-xs text-gray-600">
                  <summary className="cursor-pointer py-1 font-medium text-gray-700">
                    {g.students.length} öğrenci
                  </summary>
                  <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">
                    {g.students.map((m) => (
                      <li key={m.student.id}>
                        {m.student.firstName} {m.student.lastName}
                        <span className="text-gray-400"> · {m.student.grade}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <button
                  type="button"
                  className="mt-2 py-1 text-xs font-medium text-amber-700 hover:underline"
                  onClick={() => openEdit(g)}
                >
                  Öğrenci yok — ekle
                </button>
              )}

              {g.schedules.length > 0 && (
                <ul className="mt-2 space-y-1.5">
                  {g.schedules.map((sess) => {
                    const exclusions = sess.exclusions ?? []
                    return (
                      <li key={sess.id} className="flex items-stretch rounded-lg bg-amber-50 text-xs">
                        <button
                          type="button"
                          className="min-w-0 flex-1 rounded-l-lg px-2.5 py-2 text-left hover:bg-amber-100"
                          onClick={() => setRosterId(sess.id)}
                          title={
                            exclusions.length > 0
                              ? `Muaf: ${exclusions
                                  .map((e) => `${e.student.firstName} ${e.student.lastName}`)
                                  .join(", ")}`
                              : "Öğrenci listesini aç"
                          }
                        >
                          <span className="block font-semibold text-amber-950">
                            {DAY_NAMES[sess.dayOfWeek]} {sess.startTime}–{sess.endTime}
                          </span>
                          <span className="block text-amber-900">
                            {[
                              sess.room,
                              exclusions.length > 0 ? `${exclusions.length} muaf` : "",
                              "öğrenci listesi",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </button>
                        <button
                          type="button"
                          title="Atamayı düzenle"
                          aria-label="Atamayı düzenle"
                          className="shrink-0 px-2 text-gray-700 hover:bg-amber-100"
                          onClick={() => openEditSession(g, sess)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Atamayı sil"
                          aria-label="Atamayı sil"
                          disabled={busy}
                          className="shrink-0 rounded-r-lg px-2 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          onClick={() => void removeSchedule(sess.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="flex-1" onClick={() => openCreateSession(g)}>
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Program ata
                </Button>
                {g.students.length >= 2 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="px-3"
                    disabled={busy}
                    onClick={() => openSplit(g)}
                    title="Öğrencileri iki gruba ayır"
                  >
                    <Split className="h-3.5 w-3.5" />
                    Böl
                  </Button>
                )}
                {findAbSibling(g) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="px-3 text-indigo-800"
                    disabled={busy}
                    onClick={() => void mergeWithSibling(g)}
                    title="A/B gruplarını birleştir, Salı programı kalsın"
                  >
                    <Combine className="h-3.5 w-3.5" />
                    Birleştir
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={boardOpen} onOpenChange={(open) => boardDay === null && setBoardOpen(open)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Günlük kulüp panosu</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Günü seçin; o günün kulüpleri öğretmen, derslik ve öğrenci listesiyle Excel olarak iner.
          </p>
          <div className="grid gap-2">
            {[...WEEKDAY_INDEXES, 6, 7].map((day) => (
              <Button
                key={day}
                type="button"
                variant="outline"
                className="justify-between"
                disabled={boardDay !== null}
                onClick={() => void downloadDailyBoard(day)}
              >
                {DAY_NAMES[day % 7]}
                {boardDay === day ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent closeOnEscape className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Grubu düzenle" : "Yeni kulüp grubu"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Kulüp</Label>
                <select
                  className="mt-1 w-full rounded-md border border-gray-200 px-3 py-2 text-sm"
                  value={form.clubId}
                  disabled={!!editing}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      clubId: e.target.value,
                      studentIds: editing ? prev.studentIds : [],
                      name:
                        prev.name.trim() ||
                        clubs.find((c) => c.id === e.target.value)?.name ||
                        prev.name,
                    }))
                  }
                >
                  <option value="">Seçiniz</option>
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c._count.selections} başvuru)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Grup adı</Label>
                <Input
                  className="mt-1"
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Örn: Basketbol A"
                />
              </div>
            </div>

            <div>
              <Label>Not (opsiyonel)</Label>
              <Input
                className="mt-1"
                value={form.notes}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </div>

            <div className="rounded-xl border border-gray-200 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-gray-900">
                  Başvuranlar
                  {selectedClub ? ` · ${form.studentIds.length} seçili` : ""}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!selectedClub}
                    onClick={selectAllVisible}
                  >
                    Görünenleri seç
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={form.studentIds.length === 0}
                    onClick={() => void copySelectedStudents()}
                  >
                    <Copy className="mr-1 h-3.5 w-3.5" />
                    {copiedStudents ? "Kopyalandı" : "Kopyala"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={form.studentIds.length === 0}
                    onClick={clearStudents}
                  >
                    Temizle
                  </Button>
                </div>
              </div>
              <p className="mb-2 text-xs text-gray-500">
                Başka alt gruptaki öğrenciyi seçerseniz kayıtta o gruptan buraya taşınır.
              </p>

              {!selectedClub ? (
                <p className="py-6 text-center text-sm text-gray-500">Önce kulüp seçin</p>
              ) : poolStudents.length === 0 ? (
                <p className="py-6 text-center text-sm text-gray-500">
                  Bu kulübe henüz başvuru yok
                </p>
              ) : (
                <>
                  <div className="mb-2 flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      <Input
                        className="pl-8"
                        placeholder="Öğrenci ara…"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={showSelectedOnly ? "default" : "outline"}
                      onClick={() => setShowSelectedOnly((v) => !v)}
                    >
                      {showSelectedOnly ? "Tümünü göster" : "Sadece seçili"}
                    </Button>
                  </div>
                  <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-gray-100 p-1">
                    {filteredStudents.map((s) => {
                      const active = form.studentIds.includes(s.id)
                      const inOther = siblingGroupByStudent.get(s.id)
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggleStudent(s.id)}
                          className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                            active
                              ? "bg-violet-50 text-violet-900"
                              : "hover:bg-gray-50 text-gray-800"
                          }`}
                        >
                          <span>
                            {s.firstName} {s.lastName}
                            <span className="ml-2 text-xs text-gray-500">{s.grade}</span>
                            {inOther && !active ? (
                              <span className="ml-2 text-[10px] font-medium text-amber-700">
                                {inOther}
                              </span>
                            ) : null}
                          </span>
                          {active ? <X className="h-3.5 w-3.5 opacity-60" /> : null}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
                disabled={busy}
              >
                İptal
              </Button>
              <Button type="button" onClick={() => void save()} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? "Güncelle" : "Oluştur"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Program ataması — öğretmen seç → etüt grid (konu yok) */}
      <Dialog
        open={sessionModalOpen}
        onOpenChange={(open) => {
          if (!open) closeSessionModal()
          else setSessionModalOpen(true)
        }}
      >
        <DialogContent closeOnEscape className="max-w-6xl w-[min(96vw,72rem)] max-h-[92vh] overflow-y-auto p-0">
          <div className="sticky top-0 z-10 border-b bg-white px-6 pt-6 pb-4">
            <DialogHeader className="pr-8 mb-0">
              <DialogTitle className="text-xl">
                {editingSchedule ? "Atamayı düzenle" : "Program ata"}
                {sessionGroup ? ` — ${sessionGroup.club.name} · ${sessionGroup.name}` : ""}
              </DialogTitle>
            </DialogHeader>
          </div>

          <div className="min-h-[22rem] px-6 py-5 space-y-6">
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <div>
                <Label>Öğretmen / Rehberlik (opsiyonel)</Label>
                <div className="mt-1.5">
                  <TeacherPicker
                    autoFocus
                    teachers={teachers}
                    value={sessionForm.teacherId}
                    onChange={(teacherId) => setSessionForm((prev) => ({ ...prev, teacherId }))}
                    emptyLabel="Sonra atanacak"
                    allowClear
                  />
                </div>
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

            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <p className="font-semibold text-gray-900">Gün ve etüt saati</p>
                  <p className="text-sm text-gray-600">
                    {selectedTeacher
                      ? editingSchedule
                        ? `${selectedTeacher.firstName} ${selectedTeacher.lastName} — bir hücre seçin`
                        : `${selectedTeacher.firstName} ${selectedTeacher.lastName} — birden fazla boş hücre seçebilirsiniz`
                      : editingSchedule
                        ? "Öğretmen sonra atanabilir — bir hücre seçin"
                        : "Öğretmen sonra atanabilir — birden fazla boş hücre seçebilirsiniz"}
                  </p>
                </div>
                <p className="text-xs font-medium text-emerald-800 bg-white/80 border border-emerald-100 rounded-lg px-3 py-1.5">
                  {editingSchedule
                    ? `Seçili: ${DAY_NAMES[parseInt(sessionForm.dayOfWeek, 10) || 1]} · ${sessionForm.startTime}–${sessionForm.endTime}`
                    : selectedSlots.length === 0
                      ? "Henüz saat seçilmedi"
                      : `${selectedSlots.length} saat seçili`}
                </p>
              </div>

              {teacherBusyLoading ? (
                <div className="flex justify-center py-10 text-gray-500 gap-2">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Program yükleniyor...
                </div>
              ) : etutSlots.length === 0 ? (
                <p className="text-sm text-amber-800 py-6 text-center">
                  Tanımlı etüt saati yok. Ders saatleri’nden türü Etüt olan satırlar ekleyin.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white bg-white">
                  <table className="w-full border-collapse min-w-[640px]">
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
                      {etutSlots.map((slot) => (
                        <tr key={`${slot.startTime}-${slot.endTime}`}>
                          <td className="border-b border-r border-gray-200 p-2 text-xs font-medium text-emerald-900 bg-emerald-50/80">
                            <div>{slot.label}</div>
                            <div className="text-[10px] opacity-70 font-normal">
                              {slot.startTime}–{slot.endTime}
                            </div>
                          </td>
                          {WEEKDAY_INDEXES.map((day) => {
                            const occupied = findBusy(day, slot.startTime, slot.endTime)
                            const selected = isSelectedSlot(day, slot.startTime, slot.endTime)
                            if (occupied) {
                              return (
                                <td
                                  key={`${day}-${slot.startTime}`}
                                  className="border-b border-gray-100 p-1.5 align-top bg-rose-50"
                                  title={occupied.label}
                                >
                                  <div className="px-1 py-1">
                                    <p className="text-[10px] font-semibold text-rose-800 leading-tight line-clamp-2">
                                      {occupied.label}
                                    </p>
                                    <p className="text-[9px] text-rose-600 mt-0.5">Dolu</p>
                                  </div>
                                </td>
                              )
                            }
                            return (
                              <td
                                key={`${day}-${slot.startTime}`}
                                className={`border-b border-gray-100 p-1.5 cursor-pointer align-middle transition-colors ${
                                  selected
                                    ? "bg-emerald-100 ring-2 ring-inset ring-emerald-500"
                                    : "bg-emerald-50/70 hover:bg-emerald-100"
                                }`}
                                onClick={() => toggleSlotPick(day, slot.startTime, slot.endTime)}
                              >
                                <div className="h-11 flex items-center justify-center">
                                  <span
                                    className={`text-[10px] font-medium ${
                                      selected ? "text-emerald-900" : "text-emerald-700"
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
              )}
            </div>
          </div>

          <div className="sticky bottom-0 border-t bg-white px-6 py-4 flex flex-col sm:flex-row gap-3">
            <p className="text-xs text-gray-500 sm:flex-1 self-center">
              {editingSchedule
                ? "Öğretmeni şimdi veya sonra atayabilirsiniz."
                : "Öğretmen olmadan da etüt yerleştirebilirsiniz; sonra karttan düzenleyerek öğretmen ekleyin."}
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
              ) : editingSchedule ? (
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

      {/* Grubu böl — öğrencileri iki alt gruba ayır */}
      <Dialog
        open={splitOpen}
        onOpenChange={(open) => {
          if (!open) {
            setSplitOpen(false)
            setSplitSource(null)
          } else {
            setSplitOpen(true)
          }
        }}
      >
        <DialogContent closeOnEscape className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Grubu böl
              {splitSource ? ` — ${splitSource.club.name}` : ""}
            </DialogTitle>
          </DialogHeader>

          {splitSource ? (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Seçili öğrenciler yeni gruba taşınır; kalanlar mevcut grupta kalır. Bölme sonrası
                her karttan <strong>Program ata</strong> ile ayrı gün/saat verebilirsiniz.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Mevcut grup adı (A)</Label>
                  <Input
                    className="mt-1"
                    value={splitRenameSource}
                    onChange={(e) => setSplitRenameSource(e.target.value)}
                    placeholder="örn. Gastronomi Lise - A"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Kalacak: {(splitSource.students.length - splitMoveIds.length).toLocaleString("tr")}{" "}
                    öğrenci
                  </p>
                </div>
                <div>
                  <Label>Yeni grup adı (B)</Label>
                  <Input
                    className="mt-1"
                    value={splitNewName}
                    onChange={(e) => setSplitNewName(e.target.value)}
                    placeholder="örn. Gastronomi Lise - B"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Taşınacak: {splitMoveIds.length.toLocaleString("tr")} öğrenci
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-gray-900">
                    Yeni gruba taşınacak öğrenciler
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const sorted = [...splitSource.students].sort((a, b) =>
                          `${a.student.lastName} ${a.student.firstName}`.localeCompare(
                            `${b.student.lastName} ${b.student.firstName}`,
                            "tr"
                          )
                        )
                        const half = Math.floor(sorted.length / 2)
                        setSplitMoveIds(sorted.slice(half).map((m) => m.student.id))
                      }}
                    >
                      Yarıya böl
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={splitMoveIds.length === 0}
                      onClick={() => setSplitMoveIds([])}
                    >
                      Seçimi temizle
                    </Button>
                  </div>
                </div>

                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <Input
                    className="pl-8"
                    placeholder="Öğrenci ara…"
                    value={splitSearch}
                    onChange={(e) => setSplitSearch(e.target.value)}
                  />
                </div>

                <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-gray-100 p-1">
                  {splitFilteredStudents.map((m) => {
                    const s = m.student
                    const active = splitMoveIds.includes(s.id)
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleSplitStudent(s.id)}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                          active
                            ? "bg-emerald-50 text-emerald-900"
                            : "hover:bg-gray-50 text-gray-800"
                        }`}
                      >
                        <span>
                          {s.firstName} {s.lastName}
                          <span className="ml-2 text-xs text-gray-500">{s.grade}</span>
                        </span>
                        <span className="text-[10px] font-medium uppercase tracking-wide opacity-70">
                          {active ? "→ B" : "A’da kalır"}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setSplitOpen(false)
                    setSplitSource(null)
                  }}
                >
                  İptal
                </Button>
                <Button type="button" onClick={() => void saveSplit()} disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Böl ve oluştur"}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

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
