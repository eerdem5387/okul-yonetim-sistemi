"use client"
import { notify } from "@/lib/notify"

import { useState, useEffect, useMemo, useCallback } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import Link from "next/link"
import { RehberlikSidebar } from "@/components/layout/rehberlik-sidebar"
import { ClubGradeLevelField } from "@/components/clubs/club-grade-level-field"
import { ClubDemandsDialog } from "@/components/clubs/club-demands-dialog"
import { CLUB_GRADE_LEVELS, formatClubGradeLevelsCompact } from "@/lib/club-grade-levels"
import { DAY_LABELS } from "@/lib/schedules/time-conflict"
import { 
  Plus, 
  Trash2, 
  Users, 
  Eye, 
  Download, 
  Filter, 
  BarChart3, 
  PieChart, 
  AlertCircle,
  UserX,
  Archive,
  ClipboardCheck,
  Inbox,
  CalendarClock,
} from "lucide-react"

type StatusFilter = "all" | "available" | "full" | "empty"

interface ClubStudent {
  id: string
  firstName: string
  lastName: string
  grade: string
}

interface ClubSelection {
  id: string
  studentId: string
  student: ClubStudent
}

interface ClubScheduleSlot {
  dayOfWeek: number
  startTime: string
  endTime: string
  clubGroupId: string | null
}

interface Club {
  id: string
  name: string
  description: string | null
  capacity: number
  gradeLevels?: number[]
  exemptFromSelectionLimit?: boolean
  createdAt: string
  selections: ClubSelection[]
  instructor?: { id: string; firstName: string; lastName: string; subject?: string | null } | null
  schedules?: ClubScheduleSlot[]
  _count?: { membershipRequests?: number; demandRequests?: number; schedules?: number }
}

/** Kartta gösterilen kulüp günleri (kulüp düzeyi program varsa o, yoksa grup programları) */
function clubScheduleDays(schedules: ClubScheduleSlot[] | undefined): number[] {
  if (!schedules?.length) return []
  const clubLevel = schedules.filter((s) => s.clubGroupId == null)
  const use = clubLevel.length > 0 ? clubLevel : schedules
  return [...new Set(use.map((s) => s.dayOfWeek))].sort((a, b) => a - b)
}

function clubScheduleDayLabel(schedules: ClubScheduleSlot[] | undefined): string | null {
  const days = clubScheduleDays(schedules)
  if (days.length === 0) return null
  return days.map((d) => DAY_LABELS[d] || `Gün ${d}`).join(", ")
}

interface Student {
  id: string
  firstName: string
  lastName: string
  grade: string
}

/**
 * Kulüp yönetimi listesi. Yönetim (`/clubs`) ve rehberlik (`/rehberlik/clubs`) ekranları aynı bileşeni kullanır;
 * yalnızca bağlantıların başladığı adres ve rehberlik kenar menüsü farklıdır.
 */
export function ClubsListPage({ basePath = "/clubs", withRehberlikSidebar = false }: { basePath?: string; withRehberlikSidebar?: boolean }) {
  const [clubs, setClubs] = useState<Club[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editingClub, setEditingClub] = useState<Club | null>(null)
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    capacity: 0,
    gradeLevels: [...CLUB_GRADE_LEVELS] as number[],
    exemptFromSelectionLimit: false,
  })
  const [selectedGrade, setSelectedGrade] = useState("all")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  /** "all" | "none" (programı olmayanlar) | gün numarası */
  const [dayFilter, setDayFilter] = useState("all")
  const [demandsClub, setDemandsClub] = useState<{ id: string; name: string } | null>(null)

  const fetchClubs = useCallback(async () => {
    try {
      const response = await fetch("/api/clubs")
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }
      const data = await response.json()
      setClubs(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error("Error fetching clubs:", error)
      setClubs([])
    }
  }, [])

  const fetchStudents = useCallback(async () => {
    try {
      const response = await fetch("/api/students?limit=1000")
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }
      const data = await response.json()
      const studentsList = Array.isArray(data) ? data : (data.students || [])
      setStudents(studentsList)
    } catch (error) {
      console.error("Error fetching students:", error)
      setStudents([])
    }
  }, [])

  useEffect(() => {
    fetchClubs()
    fetchStudents()
  }, [fetchClubs, fetchStudents])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (formData.gradeLevels.length === 0) {
      notify("En az bir sınıf düzeyi seçin.")
      return
    }
    try {
      const url = editingClub ? `/api/clubs/${editingClub.id}` : "/api/clubs"
      const method = editingClub ? "PUT" : "POST"
      
      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
      })

      if (response.ok) {
        fetchClubs()
        setShowForm(false)
        setEditingClub(null)
        setFormData({
          name: "",
          description: "",
          capacity: 0,
          gradeLevels: [...CLUB_GRADE_LEVELS],
          exemptFromSelectionLimit: false,
        })
      } else {
        const err = await response.json().catch(() => ({}))
        notify((err as { error?: string }).error || "Kulüp kaydedilirken hata oluştu!")
      }
    } catch (error) {
      console.error("Error saving club:", error)
    }
  }

  const handleDelete = async (clubId: string) => {
    if (confirm("Bu kulübü silmek istediğinizden emin misiniz?")) {
      try {
        const response = await fetch(`/api/clubs/${clubId}`, {
          method: "DELETE",
        })

        if (response.ok) {
          fetchClubs()
        } else {
          notify("Kulüp silinirken hata oluştu!")
        }
      } catch (error) {
        console.error("Error deleting club:", error)
      }
    }
  }

  const handleExport = async () => {
    try {
      const response = await fetch("/api/clubs/export")
      
      if (!response.ok) {
        throw new Error("Export failed")
      }

      // Blob olarak indir
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      
      // Content-Disposition header'ından dosya adını al
      const contentDisposition = response.headers.get("Content-Disposition")
      let filename = "kulup-listesi.xlsx"
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename="(.+)"/)
        if (filenameMatch) {
          filename = filenameMatch[1]
        }
      }
      
      a.download = filename
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (error) {
      console.error("Error exporting clubs:", error)
      notify("Kulüp listesi indirilirken hata oluştu!")
    }
  }

  const totalCapacity = useMemo(() => clubs.reduce((sum, club) => sum + club.capacity, 0), [clubs])
  const totalSelections = useMemo(
    () => clubs.reduce((sum, club) => sum + club.selections.length, 0),
    [clubs]
  )
  const fullClubs = useMemo(() => clubs.filter((club) => club.selections.length >= club.capacity).length, [clubs])
  const emptyClubs = useMemo(() => clubs.filter((club) => club.selections.length === 0).length, [clubs])

  const gradeOptions = useMemo(() => {
    const grades = new Set<string>()
    students.forEach((student) => {
      if (student.grade) {
        grades.add(student.grade)
      }
    })
    return Array.from(grades).sort((a, b) => a.localeCompare(b, "tr"))
  }, [students])

  const assignedStudentIds = useMemo(() => {
    const ids = new Set<string>()
    clubs.forEach((club) => {
      club.selections.forEach((selection) => {
        if (selection.student?.id) {
          ids.add(selection.student.id)
        } else if (selection.studentId) {
          ids.add(selection.studentId)
        }
      })
    })
    return ids
  }, [clubs])

  const studentsWithoutClubs = useMemo(
    () => students.filter((student) => !assignedStudentIds.has(student.id)),
    [students, assignedStudentIds]
  )

  const filteredClubs = useMemo(() => {
    return clubs
      .filter((club) => {
        const isFull = club.selections.length >= club.capacity
        const isEmpty = club.selections.length === 0
        const hasCapacity = !isFull && !isEmpty

        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "full" && isFull) ||
          (statusFilter === "empty" && isEmpty) ||
          (statusFilter === "available" && hasCapacity)

        const matchesGrade =
          selectedGrade === "all" ||
          club.selections.some((selection) => selection.student?.grade === selectedGrade)

        const days = clubScheduleDays(club.schedules)
        const matchesDay =
          dayFilter === "all" ||
          (dayFilter === "none" ? days.length === 0 : days.includes(Number(dayFilter)))

        return matchesStatus && matchesGrade && matchesDay
      })
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "tr", { sensitivity: "base" }))
  }, [clubs, selectedGrade, statusFilter, dayFilter])

  const dayOptions = useMemo(() => {
    const counts = new Map<number, number>()
    let withoutSchedule = 0
    for (const club of clubs) {
      const days = clubScheduleDays(club.schedules)
      if (days.length === 0) withoutSchedule++
      for (const d of days) counts.set(d, (counts.get(d) ?? 0) + 1)
    }
    return {
      days: [...counts.entries()].sort((a, b) => a[0] - b[0]),
      withoutSchedule,
    }
  }, [clubs])

  const handleResetFilters = () => {
    setSelectedGrade("all")
    setDayFilter("all")
    setStatusFilter("all")
  }

  const content = (
    <div className="p-3 sm:p-4 md:p-6 space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex-1 min-w-0">
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900">Kulüp Yönetimi</h1>
          <p className="text-gray-600 mt-1 sm:mt-2 text-xs sm:text-sm">
            Kulüpleri oluşturun, filtreleyin ve stratejik olarak yönetin
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <Button variant="outline" size="sm" onClick={handleExport} className="flex-1 sm:flex-initial text-xs sm:text-sm">
            <Download className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
            <span className="hidden sm:inline">Kulüpleri İndir</span>
            <span className="sm:hidden">İndir</span>
          </Button>
          <Link href={`${basePath}/ocg-uyumu`} className="flex-1 sm:flex-initial">
            <Button variant="outline" size="sm" className="w-full text-xs sm:text-sm">
              <CalendarClock className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
              <span className="hidden sm:inline">Program Önerileri</span>
              <span className="sm:hidden">Öneriler</span>
            </Button>
          </Link>
          <Link href={`${basePath}/uye-onaylari`} className="flex-1 sm:flex-initial">
            <Button variant="outline" size="sm" className="w-full text-xs sm:text-sm">
              <ClipboardCheck className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
              <span className="hidden sm:inline">Üyelik Onayları</span>
              <span className="sm:hidden">Onaylar</span>
            </Button>
          </Link>
          <Link href={`${basePath}/yedek`} className="flex-1 sm:flex-initial">
            <Button variant="outline" size="sm" className="w-full text-xs sm:text-sm">
              <Archive className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
              <span className="hidden sm:inline">Yedekle</span>
              <span className="sm:hidden">Yedek</span>
            </Button>
          </Link>
          <Button onClick={() => setShowForm(true)} size="sm" className="flex-1 sm:flex-initial text-xs sm:text-sm">
            <Plus className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
            <span className="hidden sm:inline">Yeni Kulüp</span>
            <span className="sm:hidden">Yeni</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-2 sm:gap-3 lg:gap-4 grid-cols-2 lg:grid-cols-4">
        <Card className="card-soft border-0">
          <CardContent className="p-3 sm:p-4 lg:p-5">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm text-gray-500 truncate">Toplam Kulüp</p>
                <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 mt-0.5 sm:mt-1">{clubs.length}</p>
              </div>
              <div className="p-2 sm:p-3 rounded-lg sm:rounded-xl bg-blue-50 text-blue-600 flex-shrink-0 ml-2">
                <BarChart3 className="h-4 w-4 sm:h-5 sm:w-5 lg:h-6 lg:w-6" />
              </div>
            </div>
            <p className="text-[10px] sm:text-xs text-gray-500 mt-2 sm:mt-3">
              {fullClubs} dolu • {emptyClubs} boş
            </p>
          </CardContent>
        </Card>

        <Card className="card-soft border-0">
          <CardContent className="p-3 sm:p-4 lg:p-5">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm text-gray-500 truncate">Kontenjan</p>
                <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 mt-0.5 sm:mt-1">
                  {totalSelections}/{totalCapacity}
                </p>
              </div>
              <div className="p-2 sm:p-3 rounded-lg sm:rounded-xl bg-indigo-50 text-indigo-600 flex-shrink-0 ml-2">
                <PieChart className="h-4 w-4 sm:h-5 sm:w-5 lg:h-6 lg:w-6" />
              </div>
            </div>
            <p className="text-[10px] sm:text-xs text-gray-500 mt-2 sm:mt-3">
              Doluluk: {totalCapacity ? Math.round((totalSelections / totalCapacity) * 100) : 0}%
            </p>
          </CardContent>
        </Card>

        <Card className="card-soft border-0">
          <CardContent className="p-3 sm:p-4 lg:p-5">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm text-gray-500 truncate">Toplam Seçim</p>
                <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 mt-0.5 sm:mt-1">{totalSelections}</p>
              </div>
              <div className="p-2 sm:p-3 rounded-lg sm:rounded-xl bg-emerald-50 text-emerald-600 flex-shrink-0 ml-2">
                <Users className="h-4 w-4 sm:h-5 sm:w-5 lg:h-6 lg:w-6" />
              </div>
            </div>
            <p className="text-[10px] sm:text-xs text-gray-500 mt-2 sm:mt-3 line-clamp-2">Kulüplere kayıtlı öğrenci</p>
          </CardContent>
        </Card>

        <Card className="card-soft border-0">
          <CardContent className="p-3 sm:p-4 lg:p-5">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm text-gray-500 truncate">Seçmeyen</p>
                <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 mt-0.5 sm:mt-1">{studentsWithoutClubs.length}</p>
              </div>
              <div className="p-2 sm:p-3 rounded-lg sm:rounded-xl bg-rose-50 text-rose-600 flex-shrink-0 ml-2">
                <UserX className="h-4 w-4 sm:h-5 sm:w-5 lg:h-6 lg:w-6" />
              </div>
            </div>
            <Link
              href={`${basePath}/secim-yapmayanlar`}
              className="text-[10px] sm:text-xs font-semibold text-rose-600 mt-2 sm:mt-3 hover:underline inline-block"
            >
              Listeyi görüntüle
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card className="border-0 shadow-lg">
        <CardHeader className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-center lg:justify-between px-3 sm:px-4 lg:px-6 py-3 sm:py-4 lg:py-6">
          <div className="min-w-0 flex-1">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Filter className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600 flex-shrink-0" />
              <span className="truncate">İleri Seviye Filtreleme</span>
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm mt-1">
              Sınıf, gün, doluluk durumu ve özel listelerle görünümü özelleştirin
            </CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={handleResetFilters} className="flex-shrink-0 text-xs sm:text-sm">
            Filtreleri Sıfırla
          </Button>
        </CardHeader>
        <CardContent className="space-y-3 sm:space-y-4 px-3 sm:px-4 lg:px-6 pb-3 sm:pb-4 lg:pb-6">
          <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label className="text-xs uppercase tracking-wide text-gray-500">Sınıf</Label>
              <div className="mt-2">
                <select
                  value={selectedGrade}
                  onChange={(e) => setSelectedGrade(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                >
                  <option value="all">Tüm sınıflar</option>
                  {gradeOptions.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </div>
              <Label className="mt-3 block text-xs uppercase tracking-wide text-gray-500">Gün</Label>
              <div className="mt-2">
                <select
                  value={dayFilter}
                  onChange={(e) => setDayFilter(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                >
                  <option value="all">Tüm günler</option>
                  {dayOptions.days.map(([day, count]) => (
                    <option key={day} value={String(day)}>
                      {DAY_LABELS[day] || `Gün ${day}`} ({count})
                    </option>
                  ))}
                  {dayOptions.withoutSchedule > 0 && (
                    <option value="none">Programı olmayanlar ({dayOptions.withoutSchedule})</option>
                  )}
                </select>
              </div>
            </div>
            <div>
              <Label className="text-xs uppercase tracking-wide text-gray-500">Kulüp Durumu</Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { key: "all", label: "Tümü" },
                  { key: "available", label: "Kontenjan Var" },
                  { key: "full", label: "Dolu Kulüpler" },
                  { key: "empty", label: "Boş Kulüpler" }
                ].map((filterOption) => (
                  <Button
                    key={filterOption.key}
                    type="button"
                    variant={statusFilter === filterOption.key ? "default" : "outline"}
                    size="sm"
                    className="flex-1 min-w-[120px]"
                    onClick={() => setStatusFilter(filterOption.key as StatusFilter)}
                  >
                    {filterOption.label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="flex flex-col justify-end">
              <Label className="text-xs uppercase tracking-wide text-gray-500 mb-2">Aksiyonlar</Label>
              <div className="flex flex-wrap gap-2">
                <Link href={`${basePath}/secim-yapmayanlar`} className="flex-1">
                  <Button variant="secondary" className="w-full">
                    <AlertCircle className="h-4 w-4" />
                    Seçim Yapmayan Öğrenciler
                  </Button>
                </Link>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setShowForm(true)}
                >
                  <Plus className="h-4 w-4" />
                  Kulüp Oluştur
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {showForm && (
        <Card className="mb-4 sm:mb-6">
          <CardHeader className="px-3 sm:px-4 lg:px-6 py-3 sm:py-4 lg:py-6">
            <CardTitle className="text-base sm:text-lg lg:text-xl">{editingClub ? "Kulüp Düzenle" : "Yeni Kulüp"}</CardTitle>
          </CardHeader>
          <CardContent className="px-3 sm:px-4 lg:px-6 pb-3 sm:pb-4 lg:pb-6">
            <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4">
              <div>
                <Label htmlFor="name" className="text-xs sm:text-sm">Kulüp Adı</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                  className="h-9 sm:h-10 text-xs sm:text-sm"
                />
              </div>
              <div>
                <Label htmlFor="description" className="text-xs sm:text-sm">Açıklama</Label>
                <Input
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="h-9 sm:h-10 text-xs sm:text-sm"
                />
              </div>
              <div>
                <Label htmlFor="capacity" className="text-xs sm:text-sm">Kontejan</Label>
                <Input
                  id="capacity"
                  type="number"
                  value={formData.capacity}
                  onChange={(e) => setFormData({ ...formData, capacity: parseInt(e.target.value) })}
                  required
                  className="h-9 sm:h-10 text-xs sm:text-sm"
                />
              </div>
              <ClubGradeLevelField
                value={formData.gradeLevels}
                onChange={(gradeLevels) => setFormData({ ...formData, gradeLevels })}
              />
              <label className="flex items-start gap-3 rounded-lg border border-amber-100 bg-amber-50/60 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-gray-300"
                  checked={formData.exemptFromSelectionLimit}
                  onChange={(e) =>
                    setFormData({ ...formData, exemptFromSelectionLimit: e.target.checked })
                  }
                />
                <span>
                  <span className="block text-xs sm:text-sm font-medium text-gray-900">
                    Seçim kotasından muaf
                  </span>
                  <span className="block text-[11px] sm:text-xs text-gray-600 mt-0.5">
                    Açıkken bu kulüp öğrencinin 3 kulüp hakkından düşmez (ör. olimpiyat).
                  </span>
                </span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <Button type="submit" size="sm" className="w-full sm:w-auto text-xs sm:text-sm">
                  {editingClub ? "Güncelle" : "Oluştur"}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => {
                  setShowForm(false)
                  setEditingClub(null)
                  setFormData({
                    name: "",
                    description: "",
                    capacity: 0,
                    gradeLevels: [...CLUB_GRADE_LEVELS],
                    exemptFromSelectionLimit: false,
                  })
                }} className="w-full sm:w-auto text-xs sm:text-sm">
                  İptal
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filteredClubs.length > 0 ? (
          filteredClubs.map((club) => {
            const capacityPercentage = (club.selections.length / club.capacity) * 100
            const isFull = capacityPercentage >= 100
            const isEmpty = club.selections.length === 0
            const statusColor = isFull
              ? "bg-red-100 text-red-600"
              : isEmpty
                ? "bg-gray-100 text-gray-600"
                : "bg-emerald-100 text-emerald-600"

            const getCapacityColor = () => {
              if (isFull) return "bg-red-500"
              if (capacityPercentage >= 80) return "bg-orange-500"
              if (capacityPercentage >= 60) return "bg-yellow-500"
              return "bg-green-500"
            }

            const gradeSpecificStudents =
              selectedGrade === "all"
                ? club.selections
                : club.selections.filter((selection) => selection.student?.grade === selectedGrade)
            const scheduleDays = clubScheduleDayLabel(club.schedules)
            const gradeCompact = formatClubGradeLevelsCompact(club.gradeLevels)

            return (
              <Card
                key={club.id}
                className="card-soft hover:shadow-xl transition-all duration-200 border-0 cursor-pointer"
                onClick={() => (window.location.href = `${basePath}/${club.id}`)}
              >
                <CardHeader className="pb-2 sm:pb-3 px-3 sm:px-4 lg:px-6 pt-3 sm:pt-4 lg:pt-6 space-y-2">
                  <CardTitle className="flex items-start gap-2 text-base sm:text-lg">
                    <Users className="mt-0.5 h-4 w-4 sm:h-5 sm:w-5 icon-blue flex-shrink-0" />
                    <span className="leading-snug text-pretty hyphens-none">{club.name}</span>
                  </CardTitle>
                  <div className="flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 sm:h-8 px-2 text-[10px] sm:text-xs gap-1"
                      onClick={() => setDemandsClub({ id: club.id, name: club.name })}
                    >
                      <Inbox className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                      Talepler
                      {(club._count?.demandRequests ?? 0) > 0
                        ? ` (${club._count!.demandRequests})`
                        : ""}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => (window.location.href = `${basePath}/${club.id}`)}
                      className="h-7 w-7 sm:h-8 sm:w-8 p-0"
                    >
                      <Eye className="h-3 w-3 sm:h-4 sm:w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDelete(club.id)}
                      className="h-7 w-7 sm:h-8 sm:w-8 p-0 text-red-600 hover:text-red-700"
                    >
                      <Trash2 className="h-3 w-3 sm:h-4 sm:w-4" />
                    </Button>
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground">
                    {club.selections.length}/{club.capacity} öğrenci · {gradeCompact}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`px-2 py-0.5 text-[10px] sm:text-xs font-semibold rounded-full ${statusColor}`}>
                      {isFull ? "Dolu" : isEmpty ? "Boş" : "Kontenjan Var"}
                    </span>
                    {club.exemptFromSelectionLimit && (
                      <span className="px-2 py-0.5 text-[10px] sm:text-xs font-semibold rounded-full bg-amber-100 text-amber-800">
                        Kota dışı
                      </span>
                    )}
                    {scheduleDays ? (
                      <span className="px-2 py-0.5 text-[10px] sm:text-xs font-semibold rounded-full bg-blue-50 text-blue-700">
                        {scheduleDays}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] sm:text-xs font-semibold rounded-full bg-amber-50 text-amber-700">
                        Program yok
                      </span>
                    )}
                    {selectedGrade !== "all" && (
                      <span className="px-1.5 py-0.5 text-[10px] sm:text-xs font-semibold rounded-full bg-blue-50 text-blue-600">
                        {selectedGrade}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] sm:text-xs text-gray-500">
                    Öğretmen:{" "}
                    {club.instructor
                      ? `${club.instructor.firstName} ${club.instructor.lastName}`
                      : "Atanmadı"}
                    {(club._count?.membershipRequests ?? 0) > 0
                      ? ` · ${club._count!.membershipRequests} bekleyen talep`
                      : ""}
                  </p>
                </CardHeader>
                <CardContent className="pt-0 px-3 sm:px-4 lg:px-6 pb-3 sm:pb-4 lg:pb-6">
                  {club.description && (
                    <p className="text-xs sm:text-sm text-gray-600 mb-3 sm:mb-4 line-clamp-2">{club.description}</p>
                  )}

                  <div className="mb-3 sm:mb-4">
                    <div className="flex justify-between items-center mb-1.5 sm:mb-2">
                      <span className="text-xs sm:text-sm font-medium text-gray-700">Kontejan</span>
                      <span className="text-xs sm:text-sm text-gray-500">{Math.round(capacityPercentage)}%</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-1.5 sm:h-2">
                      <div
                        className={`h-1.5 sm:h-2 rounded-full transition-all duration-300 ${getCapacityColor()}`}
                        style={{ width: `${Math.min(capacityPercentage, 100)}%` }}
                      ></div>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-medium mb-1.5 sm:mb-2 text-xs sm:text-sm text-gray-700">
                      {selectedGrade === "all" ? "Seçen Öğrenciler" : `${selectedGrade} öğrencileri`}
                    </h4>
                    {gradeSpecificStudents.length > 0 ? (
                      <div className="max-h-20 sm:max-h-24 overflow-y-auto space-y-0.5 sm:space-y-1">
                        {gradeSpecificStudents.slice(0, 4).map((selection) => (
                          <div key={selection.id} className="text-xs sm:text-sm text-gray-600 py-0.5">
                            {selection.student.firstName} {selection.student.lastName}
                            <span className="text-[10px] sm:text-xs text-gray-400"> · {selection.student.grade}</span>
                          </div>
                        ))}
                        {gradeSpecificStudents.length > 4 && (
                          <div className="text-[10px] sm:text-xs text-gray-500">
                            +{gradeSpecificStudents.length - 4} daha fazla
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs sm:text-sm text-gray-500">
                        {selectedGrade === "all"
                          ? "Henüz öğrenci seçimi yapılmamış"
                          : "Bu sınıftan öğrenci bulunmuyor"}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })
        ) : (
          <Card className="col-span-full border-2 border-dashed border-gray-200 py-8 sm:py-12 lg:py-16 text-center">
            <CardContent className="px-4">
              <p className="text-sm sm:text-base lg:text-lg font-semibold text-gray-700">Seçili filtrelere uygun kulüp bulunamadı</p>
              <p className="text-xs sm:text-sm text-gray-500 mt-1 sm:mt-2">
                Farklı bir sınıf ya da durum seçerek sonuçları genişletebilirsiniz.
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      <ClubDemandsDialog
        clubId={demandsClub?.id ?? null}
        clubName={demandsClub?.name}
        open={!!demandsClub}
        onOpenChange={(open) => {
          if (!open) setDemandsClub(null)
        }}
      />
    </div>
  )

  if (!withRehberlikSidebar) return content
  return (
    <div className="flex h-screen overflow-hidden bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
      <RehberlikSidebar />
      <main className="flex-1 overflow-y-auto">{content}</main>
    </div>
  )
}
