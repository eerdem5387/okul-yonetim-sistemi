"use client"
import { notify } from "@/lib/notify"

import { useState, useEffect, useCallback, useMemo } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Plus,
  Trash2,
  Search,
  Calendar,
  CheckCircle,
  Users,
  FileText,
  Settings,
  Clock,
  ChevronRight,
  ChevronLeft,
  Loader2,
  Pencil,
  FileDown,
  Archive,
  ArrowLeft,
  SlidersHorizontal,
  X,
  Layers,
  UserRound,
  AlertTriangle,
} from "lucide-react"
import { ACTIVITY_MAIN_TYPES, MAIN_TYPE_LABELS, type ActivityMainType } from "@/lib/activity-types-config"

export type ActivityVerificationStatus = "IMZA_SURECINDE" | "ONAY_BEKLIYOR" | "ONAYLANDI"

export interface FaaliyetDashboardAcademicYear {
  id: string
  name: string
  isActive: boolean
}

export interface FaaliyetDashboardAcademicYearOption extends FaaliyetDashboardAcademicYear {
  eventCount: number
}

/** URL'de arşiv yılı: /faaliyet-yonetimi?yil=<academicYearId|all> */
export const ACTIVITY_YEAR_QUERY_KEY = "yil"

export function readActivityYearFromUrl(): string {
  if (typeof window === "undefined") return ""
  return new URLSearchParams(window.location.search).get(ACTIVITY_YEAR_QUERY_KEY) ?? ""
}

function writeActivityYearToUrl(yearId: string) {
  if (typeof window === "undefined") return
  const url = new URL(window.location.href)
  if (yearId) url.searchParams.set(ACTIVITY_YEAR_QUERY_KEY, yearId)
  else url.searchParams.delete(ACTIVITY_YEAR_QUERY_KEY)
  window.history.replaceState(window.history.state, "", url.toString())
}

export function withActivityYear(href: string, yearId: string): string {
  if (!yearId) return href
  const sep = href.includes("?") ? "&" : "?"
  return `${href}${sep}${ACTIVITY_YEAR_QUERY_KEY}=${encodeURIComponent(yearId)}`
}

export interface FaaliyetDashboardStats {
  total: number
  /** Aktif akademik yıldaki faaliyet sayısı */
  thisYear: number
  /** Tüm yıllardaki faaliyet sayısı */
  allYearsTotal?: number
  /** Gösterilen kapsamın akademik yılı (aktif ya da arşiv) */
  academicYear?: FaaliyetDashboardAcademicYear | null
  academicYearScope?: "active" | "year" | "all"
  activeAcademicYear?: FaaliyetDashboardAcademicYear | null
  verified: number
  unverified: number
  imzaSurecinde: number
  onayBekliyor: number
  onaylandi: number
  byCategory: Record<string, number>
  /** Ana türe göre faaliyet sayısı */
  byMainType?: Record<string, number>
  /** Kapsamdaki toplam katılım kaydı */
  totalParticipants?: number
  topStudents: Array<{
    studentId: string
    fullName: string
    grade: string
    tcNumber: string
    count: number
  }>
}

export interface FaaliyetDashboardStaffEntrySummary {
  staffId: string
  fullName: string
  departmentLabel: string
  activityCount: number
  participantCount: number
  thisYearCount: number
}

/** Birleşik liste satırı — GET /api/ib-dashboard/faaliyet-list */
export interface FaaliyetDashboardUnifiedItem {
  source: "event"
  id: string
  title: string
  sortDate: string
  participantCount: number
  verificationStatus: ActivityVerificationStatus
  detailHref: string
  teacherOrOrganizer: string | null
  typeLabel: string
  categoryLabel: string | null
  mainType?: ActivityMainType
  subtypeLabel?: string | null
  startDate?: string
  endDate?: string
}

/** Ana tür renkleri: rozet ve dağılım çubuğu */
const MAIN_TYPE_STYLE: Record<ActivityMainType, { badge: string; bar: string }> = {
  EGITIM: { badge: "bg-indigo-50 text-indigo-700 ring-indigo-200", bar: "bg-indigo-500" },
  GEZI: { badge: "bg-sky-50 text-sky-700 ring-sky-200", bar: "bg-sky-500" },
  GORSEL_SANATLAR: { badge: "bg-pink-50 text-pink-700 ring-pink-200", bar: "bg-pink-500" },
  MUZIK: { badge: "bg-violet-50 text-violet-700 ring-violet-200", bar: "bg-violet-500" },
  GASTRONOMI: { badge: "bg-orange-50 text-orange-700 ring-orange-200", bar: "bg-orange-500" },
  PROJE: { badge: "bg-teal-50 text-teal-700 ring-teal-200", bar: "bg-teal-500" },
  SPOR: { badge: "bg-amber-50 text-amber-800 ring-amber-200", bar: "bg-amber-500" },
  TURNUVA: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", bar: "bg-emerald-500" },
}

const STATUS_META: Record<
  ActivityVerificationStatus,
  { label: string; hint: string; icon: React.ElementType; badge: string; bar: string; text: string }
> = {
  IMZA_SURECINDE: {
    label: "İmza sürecinde",
    hint: "İmzalı belge yüklenecek",
    icon: FileText,
    badge: "bg-slate-100 text-slate-700",
    bar: "bg-slate-400",
    text: "text-slate-700",
  },
  ONAY_BEKLIYOR: {
    label: "Onay bekliyor",
    hint: "İnceleme bekliyor",
    icon: Clock,
    badge: "bg-amber-100 text-amber-800",
    bar: "bg-amber-400",
    text: "text-amber-700",
  },
  ONAYLANDI: {
    label: "Onaylandı",
    hint: "IB için hazır",
    icon: CheckCircle,
    badge: "bg-emerald-100 text-emerald-700",
    bar: "bg-emerald-500",
    text: "text-emerald-700",
  },
}
const STATUS_ORDER: ActivityVerificationStatus[] = ["IMZA_SURECINDE", "ONAY_BEKLIYOR", "ONAYLANDI"]

function getAuthHeaders(): HeadersInit {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null
  const h: HeadersInit = { "Content-Type": "application/json" }
  if (token) (h as Record<string, string>)["Authorization"] = `Bearer ${token}`
  return h
}

const dateFmt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric" })
const dayMonthFmt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" })
function formatRange(start?: string, end?: string, fallback?: string): string {
  const s = start ? new Date(start) : fallback ? new Date(fallback) : null
  if (!s || Number.isNaN(s.getTime())) return "—"
  const e = end ? new Date(end) : null
  if (!e || Number.isNaN(e.getTime()) || e.toDateString() === s.toDateString()) return dateFmt.format(s)
  // Aynı yıl içindeyse yıl bir kez yazılır: "20 Eki – 26 Haz 2026"
  const first = s.getFullYear() === e.getFullYear() ? dayMonthFmt.format(s) : dateFmt.format(s)
  return `${first} – ${dateFmt.format(e)}`
}

function StatusBadge({ status }: { status: ActivityVerificationStatus }) {
  const m = STATUS_META[status] ?? STATUS_META.IMZA_SURECINDE
  const Icon = m.icon
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${m.badge}`}>
      <Icon className="h-3.5 w-3.5" /> {m.label}
    </span>
  )
}

function TypeBadge({ mainType, label }: { mainType?: ActivityMainType; label: string }) {
  const cls = (mainType && MAIN_TYPE_STYLE[mainType]?.badge) || "bg-gray-50 text-gray-700 ring-gray-200"
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>
      {label}
    </span>
  )
}

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-gray-200/80 bg-white shadow-sm ${className}`}>{children}</section>
}

export interface FaaliyetDashboardProps {
  /** Varsayılan: IB Faaliyet Yönetimi */
  title?: string
  /** Varsayılan: Öğrenci faaliyetlerini yönetin... */
  subtitle?: string
  faaliyetEkleHref: string
  studentDetailHref: (studentId: string) => string
  /** Faaliyet düzenleme sihirbazı (activity_events id). Verilmezse /faaliyet-yonetimi/duzenle/[id] kullanılır. */
  faaliyetDuzenleHref?: (activityId: string) => string
  showViewerButton?: boolean
  onViewerClick?: () => void
  /** Personel bazlı istatistik sayfası */
  personelIstatistikHref?: string
  /** activity_staff_stats.view — yalnızca yetkilendirilen kullanıcılar */
  canViewStaffStats?: boolean
}

export function FaaliyetDashboard({
  title = "IB Faaliyet Yönetimi",
  subtitle = "Öğrenci faaliyetlerini yönetin, doğrulayın ve IB programına hazırlayın",
  faaliyetEkleHref,
  studentDetailHref,
  faaliyetDuzenleHref = (id) => `/faaliyet-yonetimi/duzenle/${id}`,
  showViewerButton = true,
  onViewerClick,
  personelIstatistikHref = "/faaliyet-yonetimi/personel-istatistik",
  canViewStaffStats = false,
}: FaaliyetDashboardProps) {
  const [stats, setStats] = useState<FaaliyetDashboardStats | null>(null)
  const [topStaff, setTopStaff] = useState<FaaliyetDashboardStaffEntrySummary[]>([])
  const [staffStatsSummary, setStaffStatsSummary] = useState<{
    staffWithEntries: number
    thisYearActivities: number
    totalActivities: number
  } | null>(null)
  const [listItems, setListItems] = useState<FaaliyetDashboardUnifiedItem[]>([])
  const [students, setStudents] = useState<Array<{ id: string; firstName: string; lastName: string; grade: string }>>([])
  const [loading, setLoading] = useState(true)
  const [loadingList, setLoadingList] = useState(false)
  const [studentFilter, setStudentFilter] = useState("")
  const [mainTypeFilter, setMainTypeFilter] = useState("")
  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [verificationStatusFilter, setVerificationStatusFilter] = useState("")
  const [showMoreFilters, setShowMoreFilters] = useState(false)
  const [topStudentSearch, setTopStudentSearch] = useState("")
  const [page, setPage] = useState(1)
  const [downloadingPdfKey, setDownloadingPdfKey] = useState<string | null>(null)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [listError, setListError] = useState<string | null>(null)
  const [statsError, setStatsError] = useState<string | null>(null)
  /** "" = aktif akademik yıl; <id> = arşivdeki yıl; "all" = tüm yıllar */
  const [academicYearId, setAcademicYearId] = useState<string | null>(null)
  const [yearOptions, setYearOptions] = useState<FaaliyetDashboardAcademicYearOption[]>([])
  const [activeYear, setActiveYear] = useState<FaaliyetDashboardAcademicYear | null>(null)
  const isArchive = !!academicYearId
  const yearReady = academicYearId !== null
  const yearQuery = academicYearId ? `academicYearId=${encodeURIComponent(academicYearId)}` : ""

  useEffect(() => {
    setAcademicYearId(readActivityYearFromUrl())
  }, [])

  // Arama: her tuşta değil, yazma bitince sorgula
  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return
    const t = setTimeout(() => {
      setSearch(next)
      setPage(1)
    }, 350)
    return () => clearTimeout(t)
  }, [searchInput, search])

  const fetchYearOptions = useCallback(async () => {
    try {
      const res = await fetch("/api/activity-events/academic-years", { headers: getAuthHeaders(), cache: "no-store" })
      if (res.ok) {
        const data = await res.json()
        setYearOptions(data.years ?? [])
        setActiveYear(data.active ?? null)
      }
    } catch {
      setYearOptions([])
    }
  }, [])

  useEffect(() => {
    fetchYearOptions()
  }, [fetchYearOptions])

  const selectYear = (yearId: string) => {
    setAcademicYearId(yearId)
    writeActivityYearToUrl(yearId)
    setPage(1)
  }

  /** Arşivde seçilebilen yıllar: aktif olmayan ve faaliyeti olan yıllar (seçili olan her zaman listede) */
  const archiveYears = yearOptions.filter((y) => !y.isActive && (y.eventCount > 0 || y.id === academicYearId))

  const selectedYearName =
    academicYearId === "all"
      ? "Tüm yıllar"
      : yearOptions.find((y) => y.id === academicYearId)?.name ?? stats?.academicYear?.name ?? ""

  const scopeName = isArchive ? selectedYearName || "Arşiv" : activeYear?.name ?? "Tüm faaliyetler"

  const fetchStaffSummary = useCallback(async () => {
    try {
      if (!yearReady) return
      const res = await fetch(`/api/ib-dashboard/personel-istatistik?top=6${yearQuery ? `&${yearQuery}` : ""}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      })
      if (res.ok) {
        const data = await res.json()
        setTopStaff(
          (data.staff ?? []).map((s: FaaliyetDashboardStaffEntrySummary) => ({
            staffId: s.staffId,
            fullName: s.fullName,
            departmentLabel: s.departmentLabel,
            activityCount: s.activityCount,
            participantCount: s.participantCount,
            thisYearCount: s.thisYearCount,
          }))
        )
        if (data.summary) {
          setStaffStatsSummary({
            staffWithEntries: data.summary.staffWithEntries,
            thisYearActivities: data.summary.thisYearActivities,
            totalActivities: data.summary.totalActivities,
          })
        }
      }
    } catch {
      setTopStaff([])
      setStaffStatsSummary(null)
    }
  }, [yearReady, yearQuery])

  const fetchStats = useCallback(async () => {
    try {
      if (!yearReady) return
      const res = await fetch(`/api/activity-events/stats${yearQuery ? `?${yearQuery}` : ""}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      })
      if (res.ok) {
        setStats(await res.json())
        setStatsError(null)
      } else {
        const body = await res.json().catch(() => ({}))
        setStats(null)
        setStatsError(
          (body as { error?: string }).error ||
            (res.status === 403 ? "Oturum süresi dolmuş veya yetki yok." : `İstatistikler yüklenemedi (${res.status})`)
        )
      }
    } catch {
      setStats(null)
      setStatsError("İstatistikler yüklenemedi (ağ hatası).")
    } finally {
      if (yearReady) setLoading(false)
    }
  }, [yearReady, yearQuery])

  const fetchActivities = useCallback(async () => {
    if (!yearReady) return
    setLoadingList(true)
    try {
      const params = new URLSearchParams({ page: String(page), limit: "20" })
      if (academicYearId) params.set("academicYearId", academicYearId)
      if (studentFilter) params.set("studentId", studentFilter)
      if (mainTypeFilter) params.set("mainType", mainTypeFilter)
      if (search) params.set("search", search)
      if (startDate) params.set("startDate", startDate)
      if (endDate) params.set("endDate", endDate)
      if (verificationStatusFilter) params.set("verificationStatus", verificationStatusFilter)
      const res = await fetch(`/api/ib-dashboard/faaliyet-list?${params}`, { headers: getAuthHeaders() })
      if (res.ok) {
        const data = await res.json()
        setListItems(data.items ?? [])
        setTotalPages(data.pagination?.totalPages ?? 1)
        setTotalCount(data.pagination?.total ?? 0)
        setListError(null)
      } else {
        const body = await res.json().catch(() => ({}))
        setListItems([])
        setTotalPages(1)
        setTotalCount(0)
        setListError(
          (body as { error?: string }).error ||
            (res.status === 403 ? "Oturum süresi dolmuş veya yetki yok." : `Liste yüklenemedi (${res.status})`)
        )
      }
    } catch {
      setListItems([])
      setTotalPages(1)
      setTotalCount(0)
      setListError("Liste yüklenemedi (ağ hatası).")
    } finally {
      setLoadingList(false)
    }
  }, [page, studentFilter, mainTypeFilter, search, startDate, endDate, verificationStatusFilter, yearReady, academicYearId])

  // Öğrenci filtresi listesi yalnızca ek filtreler açılınca yüklenir
  const fetchStudents = useCallback(async () => {
    try {
      const res = await fetch("/api/students?limit=2000", { headers: getAuthHeaders() })
      if (res.ok) {
        const data = await res.json()
        setStudents(Array.isArray(data) ? data : data.students ?? [])
      }
    } catch {
      setStudents([])
    }
  }, [])

  useEffect(() => {
    if ((showMoreFilters || studentFilter) && students.length === 0) fetchStudents()
  }, [showMoreFilters, studentFilter, students.length, fetchStudents])

  useEffect(() => {
    fetchStats()
    if (canViewStaffStats) fetchStaffSummary()
    else {
      setTopStaff([])
      setStaffStatsSummary(null)
    }
  }, [fetchStats, fetchStaffSummary, canViewStaffStats])

  useEffect(() => {
    fetchActivities()
  }, [fetchActivities])

  const handleDownloadPdf = async (item: FaaliyetDashboardUnifiedItem) => {
    setDownloadingPdfKey(item.id)
    try {
      // Öğrenci başına ayrı sertifika PDF'leri, tek ZIP içinde
      const res = await fetch(`/api/activity-events/${item.id}/pdf?format=zip`, { headers: getAuthHeaders() })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }))
        throw new Error(err.error || "Sertifikalar alınamadı")
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const match = res.headers.get("Content-Disposition")?.match(/filename="?([^";]+)"?/)
      const a = document.createElement("a")
      a.href = url
      a.download = match?.[1]?.trim() || `sertifikalar-${item.title.slice(0, 20)}.zip`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      notify(e instanceof Error ? e.message : "Sertifikalar indirilemedi.")
    } finally {
      setDownloadingPdfKey(null)
    }
  }

  const handleDelete = async (item: FaaliyetDashboardUnifiedItem) => {
    const message = `"${item.title}" faaliyetini ve ${item.participantCount} katılımcı kaydını kalıcı olarak silmek istediğinizden emin misiniz? Bu işlem geri alınamaz.`
    if (!confirm(message)) return
    try {
      const res = await fetch(`/api/activity-events/${item.id}`, { method: "DELETE", headers: getAuthHeaders() })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || "Silinemedi")
      }
      fetchStats()
      if (canViewStaffStats) fetchStaffSummary()
      fetchActivities()
      fetchYearOptions()
    } catch (e) {
      notify(e instanceof Error ? e.message : "Silme işlemi başarısız.")
    }
  }

  const resetFilters = () => {
    setStudentFilter("")
    setMainTypeFilter("")
    setSearchInput("")
    setSearch("")
    setStartDate("")
    setEndDate("")
    setVerificationStatusFilter("")
    setPage(1)
  }

  const toggleMainType = (mt: string) => {
    setMainTypeFilter((cur) => (cur === mt ? "" : mt))
    setPage(1)
  }
  const toggleStatus = (st: ActivityVerificationStatus) => {
    setVerificationStatusFilter((cur) => (cur === st ? "" : st))
    setPage(1)
  }

  const moreFilterCount = [studentFilter, startDate, endDate].filter(Boolean).length
  const activeFilterCount = moreFilterCount + [mainTypeFilter, verificationStatusFilter, search].filter(Boolean).length

  const studentName = useMemo(() => {
    const s = students.find((x) => x.id === studentFilter)
    return s ? `${s.firstName} ${s.lastName}` : "Seçili öğrenci"
  }, [students, studentFilter])

  const filteredTopStudents = (stats?.topStudents ?? []).filter((s) => {
    const q = topStudentSearch.trim().toLocaleLowerCase("tr")
    if (!q) return true
    return (
      s.fullName.toLocaleLowerCase("tr").includes(q) ||
      (s.grade ?? "").toLocaleLowerCase("tr").includes(q) ||
      s.tcNumber.includes(q)
    )
  })

  const statusCounts: Record<ActivityVerificationStatus, number> = {
    IMZA_SURECINDE: stats?.imzaSurecinde ?? 0,
    ONAY_BEKLIYOR: stats?.onayBekliyor ?? 0,
    ONAYLANDI: stats?.onaylandi ?? 0,
  }
  const statusTotal = STATUS_ORDER.reduce((a, s) => a + statusCounts[s], 0)
  const participantTotal = stats?.totalParticipants ?? statusTotal
  const byMainType = stats?.byMainType ?? {}
  const maxTypeCount = Math.max(1, ...ACTIVITY_MAIN_TYPES.map((mt) => byMainType[mt] ?? 0))

  if (loading && !stats) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-indigo-600" />
      </div>
    )
  }

  const selectCls =
    "h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 shadow-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 pb-12">
      {/* Başlık */}
      <header className="rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-indigo-900 px-5 py-5 text-white shadow-lg sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight">
              {title}
              {isArchive && (
                <span className="ml-2 text-base font-semibold text-amber-200">
                  · {academicYearId === "all" ? "Tüm yıllar" : "Arşiv"}
                </span>
              )}
            </h1>
            <p className="mt-0.5 text-sm text-indigo-100">{subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative inline-flex items-center" title="Akademik yıl">
              <Calendar className="pointer-events-none absolute left-3 h-4 w-4 text-indigo-100" />
              <select
                aria-label="Akademik yıl"
                value={academicYearId ?? ""}
                onChange={(e) => selectYear(e.target.value)}
                className="h-9 cursor-pointer appearance-none rounded-lg border border-white/20 bg-white/15 pl-9 pr-8 text-sm font-medium text-white hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white/40 [&>option]:text-gray-900"
              >
                <option value="">{activeYear ? `${activeYear.name} · aktif` : "Aktif yıl"}</option>
                {archiveYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} · arşiv ({y.eventCount})
                  </option>
                ))}
                <option value="all">Tüm yıllar</option>
              </select>
              <ChevronRight className="pointer-events-none absolute right-2.5 h-4 w-4 rotate-90 text-indigo-100" />
            </label>
            {showViewerButton && onViewerClick && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onViewerClick}
                className="h-9 border-0 bg-white/15 text-white hover:bg-white/25"
              >
                <Settings className="mr-2 h-4 w-4" />
                IB Viewer
              </Button>
            )}
            <Link href={faaliyetEkleHref}>
              <Button size="sm" className="h-9 bg-white font-semibold text-indigo-700 shadow hover:bg-indigo-50">
                <Plus className="mr-1.5 h-4 w-4" />
                Faaliyet Ekle
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {isArchive && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-950">
          <p className="flex items-center gap-2">
            <Archive className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>{selectedYearName}</strong> faaliyetlerini görüyorsunuz. Faaliyetler başlangıç tarihine göre
              akademik yıla kaydedilir.
            </span>
          </p>
          <Button variant="outline" size="sm" onClick={() => selectYear("")} className="h-8 border-amber-300 bg-white">
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Aktif yıla dön
          </Button>
        </div>
      )}

      {(listError || statsError) && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Veriler yüklenemedi</p>
            <p className="mt-0.5 text-red-800">
              {statsError || listError} Kayıtlarınız etkilenmez; genellikle çıkış yapıp yeniden giriş yapmak sorunu çözer.
            </p>
          </div>
        </div>
      )}

      {/* Özet */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Panel className="p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500">Faaliyet</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-gray-900">{stats?.total ?? 0}</p>
            </div>
            <span className="rounded-xl bg-indigo-50 p-2.5 text-indigo-600">
              <Layers className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            {scopeName}
            {academicYearId !== "all" && stats?.allYearsTotal != null && ` · Tüm yıllar: ${stats.allYearsTotal}`}
          </p>
        </Panel>

        <Panel className="p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500">Öğrenci katılımı</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-gray-900">{participantTotal}</p>
            </div>
            <span className="rounded-xl bg-sky-50 p-2.5 text-sky-600">
              <Users className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-2 text-xs text-gray-500">Faaliyetlere kayıtlı toplam katılım</p>
        </Panel>

        <Panel className="p-5 sm:col-span-2">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-medium text-gray-500">Katılımcı doğrulama durumu</p>
            <p className="text-xs text-gray-400">
              {statusTotal > 0 ? `%${Math.round((statusCounts.ONAYLANDI / statusTotal) * 100)} onaylandı` : "Kayıt yok"}
            </p>
          </div>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
            {STATUS_ORDER.map((st) =>
              statusCounts[st] > 0 ? (
                <div
                  key={st}
                  className={STATUS_META[st].bar}
                  style={{ width: `${(statusCounts[st] / Math.max(1, statusTotal)) * 100}%` }}
                />
              ) : null
            )}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {STATUS_ORDER.map((st) => {
              const m = STATUS_META[st]
              const active = verificationStatusFilter === st
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => toggleStatus(st)}
                  title={`${m.label} durumundaki faaliyetleri listele`}
                  className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    active ? "border-indigo-300 bg-indigo-50 ring-1 ring-indigo-200" : "border-gray-100 hover:border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-medium text-gray-600">
                    <span className={`h-2 w-2 rounded-full ${m.bar}`} />
                    {m.label}
                  </span>
                  <span className={`mt-0.5 block text-xl font-bold tabular-nums ${m.text}`}>{statusCounts[st]}</span>
                  <span className="block truncate text-[11px] text-gray-400">{m.hint}</span>
                </button>
              )
            })}
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Faaliyet listesi */}
        <Panel className="min-w-0">
          <div className="border-b border-gray-100 p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-gray-900">Faaliyetler</h2>
              <p className="text-sm text-gray-500">
                {loadingList ? "Yükleniyor…" : `${totalCount} faaliyet`}
                {activeFilterCount > 0 && " · filtrelenmiş"}
              </p>
            </div>

            <div className="mt-3 flex flex-col gap-2 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  type="search"
                  placeholder="Faaliyet adı veya açıklama ara…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="h-9 w-full rounded-lg border border-gray-200 bg-white pl-9 pr-3 text-sm shadow-sm placeholder:text-gray-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                <select
                  aria-label="Faaliyet türü"
                  value={mainTypeFilter}
                  onChange={(e) => {
                    setMainTypeFilter(e.target.value)
                    setPage(1)
                  }}
                  className={`${selectCls} w-full sm:w-40`}
                >
                  <option value="">Tüm türler</option>
                  {ACTIVITY_MAIN_TYPES.map((mt) => (
                    <option key={mt} value={mt}>
                      {MAIN_TYPE_LABELS[mt]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Doğrulama durumu"
                  value={verificationStatusFilter}
                  onChange={(e) => {
                    setVerificationStatusFilter(e.target.value)
                    setPage(1)
                  }}
                  className={`${selectCls} w-full sm:w-40`}
                >
                  <option value="">Tüm durumlar</option>
                  {STATUS_ORDER.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_META[st].label}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowMoreFilters((v) => !v)}
                  aria-expanded={showMoreFilters}
                  className={`h-9 shrink-0 ${showMoreFilters || moreFilterCount ? "border-indigo-300 text-indigo-700" : ""}`}
                >
                  <SlidersHorizontal className="mr-1.5 h-4 w-4" />
                  Filtreler
                  {moreFilterCount > 0 && (
                    <span className="ml-1.5 rounded-full bg-indigo-600 px-1.5 text-[11px] font-semibold text-white">
                      {moreFilterCount}
                    </span>
                  )}
                </Button>
              </div>
            </div>

            {showMoreFilters && (
              <div className="mt-3 grid gap-3 rounded-xl bg-gray-50 p-3 sm:grid-cols-3">
                <label className="text-xs font-medium text-gray-600">
                  Öğrenci
                  <select
                    value={studentFilter}
                    onChange={(e) => {
                      setStudentFilter(e.target.value)
                      setPage(1)
                    }}
                    className={`${selectCls} mt-1 w-full`}
                  >
                    <option value="">{students.length ? "Tüm öğrenciler" : "Yükleniyor…"}</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName} {s.grade ? `(${s.grade})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-gray-600">
                  Başlangıç (en erken)
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value)
                      setPage(1)
                    }}
                    className={`${selectCls} mt-1 w-full`}
                  />
                </label>
                <label className="text-xs font-medium text-gray-600">
                  Bitiş (en geç)
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value)
                      setPage(1)
                    }}
                    className={`${selectCls} mt-1 w-full`}
                  />
                </label>
              </div>
            )}

            {activeFilterCount > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {search && <FilterChip label={`“${search}”`} onClear={() => setSearchInput("")} />}
                {mainTypeFilter && (
                  <FilterChip
                    label={MAIN_TYPE_LABELS[mainTypeFilter as ActivityMainType] ?? mainTypeFilter}
                    onClear={() => toggleMainType(mainTypeFilter)}
                  />
                )}
                {verificationStatusFilter && (
                  <FilterChip
                    label={STATUS_META[verificationStatusFilter as ActivityVerificationStatus]?.label ?? verificationStatusFilter}
                    onClear={() => setVerificationStatusFilter("")}
                  />
                )}
                {studentFilter && <FilterChip label={studentName} onClear={() => setStudentFilter("")} />}
                {startDate && <FilterChip label={`${startDate} sonrası`} onClear={() => setStartDate("")} />}
                {endDate && <FilterChip label={`${endDate} öncesi`} onClear={() => setEndDate("")} />}
                <button type="button" onClick={resetFilters} className="ml-1 text-xs font-medium text-indigo-600 hover:underline">
                  Tümünü temizle
                </button>
              </div>
            )}
          </div>

          {loadingList && listItems.length === 0 ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
            </div>
          ) : listItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <FileText className="mb-3 h-10 w-10 text-gray-300" />
              {activeFilterCount > 0 ? (
                <>
                  <p className="font-medium text-gray-700">Filtrelere uygun faaliyet yok</p>
                  <button type="button" onClick={resetFilters} className="mt-2 text-sm font-medium text-indigo-600 hover:underline">
                    Filtreleri temizle
                  </button>
                </>
              ) : (
                <>
                  <p className="font-medium text-gray-700">{scopeName} için henüz faaliyet yok</p>
                  <Link href={faaliyetEkleHref} className="mt-3">
                    <Button size="sm">
                      <Plus className="mr-1.5 h-4 w-4" /> İlk faaliyeti ekle
                    </Button>
                  </Link>
                </>
              )}
            </div>
          ) : (
            <div className={loadingList ? "opacity-60 transition-opacity" : ""}>
              {/* Masaüstü tablo */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                      <th className="px-4 py-3">Faaliyet</th>
                      <th className="px-3 py-3">Tarih</th>
                      <th className="px-3 py-3 text-center">Kişi</th>
                      <th className="px-3 py-3">Durum</th>
                      <th className="px-4 py-3 text-right">
                        <span className="sr-only">İşlemler</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {listItems.map((row) => (
                      <tr key={row.id} className="group hover:bg-indigo-50/30">
                        <td className="min-w-[220px] px-4 py-3">
                          <Link href={row.detailHref} className="line-clamp-2 font-medium text-gray-900 hover:text-indigo-700">
                            {row.title}
                          </Link>
                          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gray-500">
                            <TypeBadge mainType={row.mainType} label={row.subtypeLabel ? `${row.typeLabel} · ${row.subtypeLabel}` : row.typeLabel} />
                            <span className="truncate">{row.teacherOrOrganizer ?? "—"}</span>
                          </p>
                        </td>
                        <td className="min-w-[110px] px-3 py-3 text-gray-600">
                          {formatRange(row.startDate, row.endDate, row.sortDate)}
                        </td>
                        <td className="px-3 py-3 text-center font-medium tabular-nums text-gray-800">{row.participantCount}</td>
                        <td className="px-3 py-3">
                          <StatusBadge status={row.verificationStatus} />
                        </td>
                        <td className="px-4 py-3">
                          <RowActions
                            row={row}
                            editHref={faaliyetDuzenleHref(row.id)}
                            downloading={downloadingPdfKey === row.id}
                            onDownload={() => handleDownloadPdf(row)}
                            onDelete={() => handleDelete(row)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobil kartlar */}
              <ul className="divide-y divide-gray-100 md:hidden">
                {listItems.map((row) => (
                  <li key={row.id} className="p-4">
                    <Link href={row.detailHref} className="block">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-medium text-gray-900">{row.title}</p>
                        <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                      </div>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {row.teacherOrOrganizer ?? "—"} · {formatRange(row.startDate, row.endDate, row.sortDate)}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <TypeBadge mainType={row.mainType} label={row.typeLabel} />
                        <StatusBadge status={row.verificationStatus} />
                        <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                          <Users className="h-3.5 w-3.5" /> {row.participantCount}
                        </span>
                      </div>
                    </Link>
                    <div className="mt-2">
                      <RowActions
                        row={row}
                        editHref={faaliyetDuzenleHref(row.id)}
                        downloading={downloadingPdfKey === row.id}
                        onDownload={() => handleDownloadPdf(row)}
                        onDelete={() => handleDelete(row)}
                        align="start"
                      />
                    </div>
                  </li>
                ))}
              </ul>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3">
                  <p className="text-sm text-gray-500">
                    Sayfa {page} / {totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                      <ChevronLeft className="h-4 w-4" />
                      <span className="ml-1 hidden sm:inline">Önceki</span>
                    </Button>
                    <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                      <span className="mr-1 hidden sm:inline">Sonraki</span>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>

        {/* Yan panel */}
        <aside className="space-y-6">
          <Panel className="p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-gray-900">Türlere göre</h2>
              <p className="text-xs text-gray-400">Filtrelemek için tıklayın</p>
            </div>
            <ul className="mt-3 space-y-1">
              {ACTIVITY_MAIN_TYPES.map((mt) => {
                const count = byMainType[mt] ?? 0
                const active = mainTypeFilter === mt
                return (
                  <li key={mt}>
                    <button
                      type="button"
                      onClick={() => toggleMainType(mt)}
                      aria-pressed={active}
                      className={`w-full rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                        active ? "bg-indigo-50 ring-1 ring-indigo-200" : "hover:bg-gray-50"
                      } ${count === 0 && !active ? "opacity-60" : ""}`}
                    >
                      <span className="flex items-center justify-between text-sm">
                        <span className={active ? "font-semibold text-indigo-800" : "text-gray-700"}>{MAIN_TYPE_LABELS[mt]}</span>
                        <span className="font-semibold tabular-nums text-gray-900">{count}</span>
                      </span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-100">
                        <span
                          className={`block h-full rounded-full ${MAIN_TYPE_STYLE[mt].bar}`}
                          style={{ width: `${(count / maxTypeCount) * 100}%` }}
                        />
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-gray-900">En aktif öğrenciler</h2>
              <p className="text-xs text-gray-400">{scopeName}</p>
            </div>
            {(stats?.topStudents?.length ?? 0) > 0 ? (
              <>
                <div className="relative mt-3">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    type="search"
                    placeholder="Ad, sınıf veya TC…"
                    value={topStudentSearch}
                    onChange={(e) => setTopStudentSearch(e.target.value)}
                    className="h-9 w-full rounded-lg border border-gray-200 pl-9 pr-3 text-sm placeholder:text-gray-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
                <ul className="-mx-2 mt-2 max-h-[360px] overflow-y-auto">
                  {filteredTopStudents.map((s) => (
                    <li key={s.studentId}>
                      <Link
                        href={withActivityYear(studentDetailHref(s.studentId), academicYearId ?? "")}
                        className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-gray-50"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">
                          {s.fullName
                            .split(" ")
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((w) => w[0])
                            .join("")
                            .toLocaleUpperCase("tr")}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-gray-900">{s.fullName}</span>
                          <span className="block text-xs text-gray-500">{s.grade || "—"}</span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-700">{s.count}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
                      </Link>
                    </li>
                  ))}
                  {filteredTopStudents.length === 0 && (
                    <li className="px-2 py-6 text-center text-sm text-gray-500">Aramaya uygun öğrenci yok.</li>
                  )}
                </ul>
              </>
            ) : (
              <div className="flex flex-col items-center py-8 text-center text-gray-500">
                <UserRound className="mb-2 h-8 w-8 text-gray-300" />
                <p className="text-sm">Henüz katılım verisi yok</p>
              </div>
            )}
          </Panel>

          {canViewStaffStats && (
            <Panel className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Personel girişleri</h2>
                  {staffStatsSummary && (
                    <p className="mt-0.5 text-xs text-gray-500">
                      {staffStatsSummary.staffWithEntries} personel ·{" "}
                      {isArchive ? staffStatsSummary.totalActivities : staffStatsSummary.thisYearActivities} kayıt
                    </p>
                  )}
                </div>
                <Link
                  href={withActivityYear(personelIstatistikHref, academicYearId ?? "")}
                  className="inline-flex items-center text-xs font-medium text-indigo-600 hover:underline"
                >
                  Tümü <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {topStaff.length > 0 ? (
                <ul className="-mx-2 mt-2">
                  {topStaff.map((s) => (
                    <li key={s.staffId}>
                      <Link
                        href={withActivityYear(`${personelIstatistikHref}?staffId=${s.staffId}`, academicYearId ?? "")}
                        className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-gray-50"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-gray-900">{s.fullName}</span>
                          <span className="block text-xs text-gray-500">{s.departmentLabel}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-semibold tabular-nums text-gray-900">{s.activityCount}</span>
                          <span className="block text-[11px] text-gray-400">faaliyet</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-center text-sm text-gray-500">Henüz personel kaydı yok.</p>
              )}
            </Panel>
          )}
        </aside>
      </div>
    </div>
  )
}

function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex max-w-[220px] items-center gap-1 rounded-full bg-indigo-50 py-0.5 pl-2.5 pr-1 text-xs font-medium text-indigo-700">
      <span className="truncate">{label}</span>
      <button type="button" onClick={onClear} aria-label={`${label} filtresini kaldır`} className="rounded-full p-0.5 hover:bg-indigo-100">
        <X className="h-3 w-3" />
      </button>
    </span>
  )
}

function RowActions({
  row,
  editHref,
  downloading,
  onDownload,
  onDelete,
  align = "end",
}: {
  row: FaaliyetDashboardUnifiedItem
  editHref: string
  downloading: boolean
  onDownload: () => void
  onDelete: () => void
  align?: "start" | "end"
}) {
  const btn = "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-50"
  return (
    <div className={`flex items-center gap-0.5 ${align === "end" ? "justify-end" : "justify-start"}`}>
      <button
        type="button"
        className={`${btn} text-gray-500 hover:bg-blue-50 hover:text-blue-700`}
        title="Sertifikalar (her öğrenciye ayrı PDF, ZIP)"
        aria-label={`${row.title} sertifikalarını indir`}
        onClick={onDownload}
        disabled={downloading || row.participantCount === 0}
      >
        {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
      </button>
      <Link href={editHref} className={`${btn} text-gray-500 hover:bg-gray-100 hover:text-gray-800`} title="Düzenle" aria-label={`${row.title} düzenle`}>
        <Pencil className="h-4 w-4" />
      </Link>
      <button
        type="button"
        className={`${btn} text-gray-400 hover:bg-red-50 hover:text-red-600`}
        onClick={onDelete}
        title="Sil"
        aria-label={`${row.title} sil`}
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )
}
