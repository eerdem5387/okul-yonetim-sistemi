"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  CalendarDays,
  Loader2,
  Maximize,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  School,
  User,
  Users,
  X,
} from "lucide-react"
import { SchoolWideScheduleBoard } from "@/components/schedules/school-wide-schedule-board"
import { TeachersWideScheduleBoard } from "@/components/schedules/teachers-wide-schedule-board"
import { ClubStudyWideScheduleBoard } from "@/components/schedules/club-study-wide-schedule-board"
import { StudentEtutMatrixBoard } from "@/components/schedules/student-etut-matrix-board"
import { FilterChip, SearchField, Segmented } from "@/components/schedules/schedule-ui"
import { notify } from "@/lib/notify"
import { printTables } from "@/lib/schedules/print-tables"
import {
  buildSectionPdf,
  downloadBlob,
  sectionPdfFileName,
  splitRowsBySection,
} from "@/lib/schedules/student-matrix-pdf"
import { DAY_NAMES, DAY_SHORT, WEEKDAY_INDEXES, type GradeBand, type LessonSlot } from "@/lib/schedules/lesson-slots"
import type { SlotKind } from "@/lib/schedules/day-templates"

export type FullscreenBoard = "classes" | "teachers" | "activities" | "students"

const BOARDS: Array<{ id: FullscreenBoard; label: string; search: string; icon: React.ReactNode }> = [
  { id: "classes", label: "Sınıflar", search: "Sınıf, ders veya öğretmen ara", icon: <School className="h-3.5 w-3.5" /> },
  { id: "teachers", label: "Öğretmenler", search: "Öğretmen veya branş ara", icon: <User className="h-3.5 w-3.5" /> },
  { id: "activities", label: "ÖÇG & Kulüp", search: "Öğretmen, grup veya kulüp ara", icon: <CalendarDays className="h-3.5 w-3.5" /> },
  { id: "students", label: "Öğrenciler", search: "Öğrenci ara", icon: <Users className="h-3.5 w-3.5" /> },
]

const ZOOMS = [0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3]
const ZOOM_KEY = "ders-programi-zoom"
const iconButton =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"

type Slot = LessonSlot & { kind?: SlotKind }

export function ScheduleFullscreen({
  board,
  onBoardChange,
  onClose,
  classes,
  band,
  onBandChange,
  ortaokulSlots,
  liseSlots,
  gradeEtutExams,
  onSelectTeacher,
  onSelectSession,
}: {
  board: FullscreenBoard
  onBoardChange: (board: FullscreenBoard) => void
  onClose: () => void
  classes: Array<{ id: string; name: string; grade: number; section: string }>
  band: GradeBand
  onBandChange: (band: GradeBand) => void
  ortaokulSlots: Slot[]
  liseSlots: Slot[]
  gradeEtutExams: Array<{
    id: string
    grade: number
    dayOfWeek: number
    startTime: string
    endTime: string
    title: string
  }>
  onSelectTeacher: (teacherId: string) => void
  onSelectSession: (sessionId: string) => void
}) {
  const boardRef = useRef<HTMLDivElement>(null)
  const nativeToggleRef = useRef(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const [search, setSearch] = useState("")
  const [day, setDay] = useState<number | "all">("all")
  const [kind, setKind] = useState<"all" | "class" | "club" | "study" | "deneme">("all")
  const [onlyScheduled, setOnlyScheduled] = useState(true)
  const [conflictsOnly, setConflictsOnly] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [printPicker, setPrintPicker] = useState(false)
  const [zoom, setZoom] = useState(() => {
    const saved = Number(localStorage.getItem(ZOOM_KEY))
    return ZOOMS.includes(saved) ? saved : 1
  })

  useEffect(() => {
    localStorage.setItem(ZOOM_KEY, String(zoom))
  }, [zoom])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    closeRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      // Üstte açık bir pencere varken Esc tam ekranı (ve yazılanları) kapatmasın
      if (document.querySelector(".fixed.inset-0.backdrop-blur-sm")) return
      onCloseRef.current()
    }
    // Monitör tam kaplıyken Esc'i tarayıcı yutar; o çıkışı da Esc say (düğmeyle çıkış hariç)
    const onNative = () => {
      if (document.fullscreenElement) return
      const byButton = nativeToggleRef.current
      nativeToggleRef.current = false
      if (byButton || document.querySelector(".fixed.inset-0.backdrop-blur-sm")) return
      onCloseRef.current()
    }
    window.addEventListener("keydown", onKey)
    document.addEventListener("fullscreenchange", onNative)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener("keydown", onKey)
      document.removeEventListener("fullscreenchange", onNative)
      if (document.fullscreenElement) void document.exitFullscreen()
    }
  }, [])

  const current = BOARDS.find((b) => b.id === board) ?? BOARDS[0]
  const etutKind = kind === "class" || kind === "deneme" ? "all" : kind
  const zoomIndex = ZOOMS.indexOf(zoom)

  // Mobil üst çubuğun altında kalmaması için sayfanın en üst katmanında çizilir
  return createPortal(
    <div className="fixed inset-0 z-[75] flex flex-col bg-slate-100">
      <header className="shrink-0 space-y-2 border-b border-gray-200 bg-white px-3 py-2 sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <Segmented
            label="Tam ekran tablosu"
            value={board}
            onChange={(next) => {
              setSearch("")
              onBoardChange(next)
            }}
            options={BOARDS}
            className="min-w-0"
          />
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              className={`${iconButton} hidden sm:inline-flex`}
              title="Monitörü tam kapla"
              aria-label="Monitörü tam kapla"
              onClick={() => {
                if (document.fullscreenElement) {
                  nativeToggleRef.current = true
                  void document.exitFullscreen()
                } else void document.documentElement.requestFullscreen?.().catch(() => notify("Tarayıcı tam ekrana izin vermedi."))
              }}
            >
              <Maximize className="h-4 w-4" />
            </button>
            <button
              ref={closeRef}
              type="button"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-700"
              title="Kapat (Esc)"
              aria-label="Tam ekranı kapat"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">Kapat (Esc)</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder={current.search}
            className="w-56 shrink-0 sm:w-64"
          />
          <Segmented<number | "all">
            label="Gün"
            className="shrink-0"
            value={day}
            onChange={setDay}
            options={[
              { id: "all", label: "Hafta" },
              ...WEEKDAY_INDEXES.map((d) => ({ id: d as number, label: DAY_SHORT[d] })),
            ]}
          />
          {(board === "classes" || board === "students") && (
            <Segmented<GradeBand>
              label="Kademe"
              className="shrink-0"
              value={band}
              onChange={onBandChange}
              options={[
                { id: "all", label: "Tümü" },
                { id: "ortaokul", label: "Ortaokul" },
                { id: "lise", label: "Lise" },
              ]}
            />
          )}
          {board !== "classes" && (
            <Segmented
              label="Tür"
              className="shrink-0"
              value={board === "teachers" ? kind : etutKind}
              onChange={setKind}
              options={[
                { id: "all" as const, label: "Tüm türler" },
                ...(board === "teachers" ? [{ id: "class" as const, label: "Ders" }] : []),
                { id: "club" as const, label: "Kulüp" },
                { id: "study" as const, label: "ÖÇG" },
                ...(board === "teachers" ? [{ id: "deneme" as const, label: "Deneme" }] : []),
              ]}
            />
          )}
          {board === "teachers" && (
            <>
              <FilterChip active={onlyScheduled} onClick={() => setOnlyScheduled((v) => !v)}>
                Programı olanlar
              </FilterChip>
              <FilterChip active={conflictsOnly} onClick={() => setConflictsOnly((v) => !v)}>
                Çakışanlar
              </FilterChip>
            </>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              className={iconButton}
              aria-label="Küçült"
              title="Küçült"
              disabled={zoomIndex <= 0}
              onClick={() => setZoom(ZOOMS[zoomIndex - 1])}
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="w-11 text-center text-xs font-semibold tabular-nums text-gray-700"
              title="%100'e dön"
              onClick={() => setZoom(1)}
            >
              %{Math.round(zoom * 100)}
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label="Büyüt"
              title="Büyüt"
              disabled={zoomIndex >= ZOOMS.length - 1}
              onClick={() => setZoom(ZOOMS[zoomIndex + 1])}
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label="Yenile"
              title="Yenile"
              onClick={() => setRefreshKey((n) => n + 1)}
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label="Yazdır"
              title={board === "students" ? "Sınıf düzeyi seçip şube PDF'lerini indir" : "Görünen tabloyu yazdır"}
              onClick={() => {
                if (board === "students") {
                  setPrintPicker(true)
                  return
                }
                const scope = day === "all" ? "Haftalık" : DAY_NAMES[day]
                if (!printTables(boardRef.current, `${current.label} — ${scope} program`)) notify("Yazdırılacak tablo yok")
              }}
            >
              <Printer className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <div ref={boardRef} className="min-h-0 flex-1 overflow-hidden p-2 sm:p-3">
        {board === "classes" ? (
          <SchoolWideScheduleBoard
            key={refreshKey}
            classes={classes}
            band={band}
            ortaokulSlots={ortaokulSlots}
            liseSlots={liseSlots}
            gradeEtutExams={gradeEtutExams}
            day={day}
            search={search}
            zoom={zoom}
          />
        ) : board === "teachers" ? (
          <TeachersWideScheduleBoard
            key={refreshKey}
            ortaokulSlots={ortaokulSlots}
            liseSlots={liseSlots}
            onlyScheduled={onlyScheduled}
            conflictsOnly={conflictsOnly}
            kindFilter={kind}
            search={search}
            day={day}
            zoom={zoom}
            onSelectTeacher={onSelectTeacher}
          />
        ) : board === "activities" ? (
          <ClubStudyWideScheduleBoard
            key={refreshKey}
            kindFilter={etutKind}
            search={search}
            day={day}
            zoom={zoom}
            onSelectSession={onSelectSession}
          />
        ) : (
          <StudentEtutMatrixBoard
            key={band}
            refreshKey={refreshKey}
            kindFilter={etutKind}
            bandHint={band}
            search={search}
            day={day}
            zoom={zoom}
          />
        )}
      </div>
      {printPicker && (
        <PrintGradePicker
          grades={band === "ortaokul" ? [5, 6, 7, 8] : band === "lise" ? [9, 10, 11, 12] : [5, 6, 7, 8, 9, 10, 11, 12]}
          onClose={() => setPrintPicker(false)}
        />
      )}
    </div>,
    document.body
  )
}

/** Öğrenci tablosunu yazdırmadan önce tek bir sınıf düzeyi seçtirir. */
function PrintGradePicker({ grades, onClose }: { grades: number[]; onClose: () => void }) {
  const [loading, setLoading] = useState<number | null>(null)
  const [progress, setProgress] = useState("")
  const firstRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    firstRef.current?.focus()
    // Esc yalnızca bu pencereyi kapatsın, tam ekranı değil
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.preventDefault()
      e.stopPropagation()
      onCloseRef.current()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])

  const print = async (grade: number) => {
    setLoading(grade)
    try {
      const res = await fetch(`/api/schedules/student-etut-matrix?grade=${grade}`, { cache: "no-store" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Tablo alınamadı")
      const rows = data.byGrade?.[String(grade)] ?? []
      if (rows.length === 0) {
        notify(`${grade}. sınıfta öğrenci yok`)
        return
      }
      // Her şube ayrı PDF olarak indirilir (6/A, 6/B, …)
      const sections = splitRowsBySection(grade, rows)
      for (const [i, [name, sectionRows]] of sections.entries()) {
        setProgress(`${name} hazırlanıyor (${i + 1}/${sections.length})`)
        const blob = await buildSectionPdf(name, data.weekdays ?? [], sectionRows)
        downloadBlob(blob, sectionPdfFileName(name))
        // Tarayıcı art arda indirmeleri birleştirmesin
        await new Promise((r) => setTimeout(r, 400))
      }
      notify(`${sections.length} şube PDF'i indirildi: ${sections.map(([n]) => n).join(", ")}`)
      onClose()
    } catch (e) {
      notify(e instanceof Error ? e.message : "PDF oluşturulamadı")
    } finally {
      setLoading(null)
      setProgress("")
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="print-grade-title"
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="print-grade-title" className="text-base font-semibold text-gray-900">
              Hangi sınıf düzeyi indirilsin?
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Seçtiğiniz düzeyin her şubesi (ör. 6/A, 6/B) ayrı bir PDF olarak indirilir; yazılar hücrelere sığan en büyük boyuttadır.
            </p>
          </div>
          <button
            type="button"
            className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            aria-label="Kapat"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2">
          {grades.map((g, i) => (
            <button
              key={g}
              ref={i === 0 ? firstRef : undefined}
              type="button"
              disabled={loading !== null}
              onClick={() => void print(g)}
              className="inline-flex h-12 items-center justify-center rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-800 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {loading === g ? <Loader2 className="h-4 w-4 animate-spin" /> : `${g}. sınıf`}
            </button>
          ))}
        </div>
        {progress && (
          <p className="mt-3 flex items-center gap-2 text-xs text-gray-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {progress}
          </p>
        )}
      </div>
    </div>
  )
}
