"use client"

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Download, History, Loader2, UserPen, X } from "lucide-react"
import { notify } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { EmptyState, LoadingState, SearchField, Segmented } from "@/components/schedules/schedule-ui"
import { CLUB_GRADE_LEVELS, formatClubGradeLevels } from "@/lib/club-grade-levels"
import { DAY_NAMES, DAY_SHORT } from "@/lib/schedules/lesson-slots"
import {
  buildTopicBoard,
  foldSearch,
  type TopicBoardGroup,
  type TopicBoardRow,
  type TopicEntry,
  type TopicGroup,
} from "@/lib/schedules/topic-history-board"
import { downloadTopicHistoryExcel } from "@/lib/schedules/topic-history-excel"
import { isoDateTR } from "@/lib/dates"
import { addIsoDays, formatIsoDay, formatWeek, mondayOfIso } from "@/lib/schedules/weeks"

type Payload = { today: string; firstDate: string | null; groups: TopicGroup[]; entries: TopicEntry[] }

const GRADE_OPTIONS = [{ id: 0, label: "Tüm sınıflar" }, ...CLUB_GRADE_LEVELS.map((n) => ({ id: n as number, label: `${n}.` }))]
/** Sunucu tek istekte en fazla 400 gün okur */
const MAX_WEEKS = 56
/** Tatil haftaları sütun olmaz; yine de istenen sayıda dolu hafta çıksın diye fazladan okunan hafta */
const SPARE_WEEKS = 4
/** Sabit satır yükseklikleri: yapışkan başlıklar üst üste binmesin */
const HEAD_H = 44
const GRADE_H = 34
/** Bundan dar hafta sütunu okunmaz; sığmazsa tablo yana kayar */
const WEEK_W = 215
const GROUP_W = 120

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`))

type Span = 4 | 8 | 12 | 0

/**
 * ÖÇG konu geçmişi: tek tablo. Satır = ÖÇG'nin haftalık etüt saati, sütun = hafta, hücre = işlenen konu.
 * Etüt saati, öğretmen ve derslik hücrenin içindedir. ÖÇG'ler sınıf düzeyine göre bölümlenir; grup adı,
 * sınıf ve hafta başlıkları kaydırırken sabit kalır. Her zaman tam ekran açılır (Esc kapatır).
 */
export function StudyTopicHistory({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])
  const [span, setSpan] = useState<Span>(4)
  const [grade, setGrade] = useState<number>(0)
  const [search, setSearch] = useState("")
  const query = useDeferredValue(foldSearch(search.trim()))
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [exporting, setExporting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const thisWeek = mondayOfIso(isoDateTR())
      const from = addIsoDays(thisWeek, -7 * (span ? span + SPARE_WEEKS : MAX_WEEKS))
      const res = await fetch(`/api/study-groups/topic-history?from=${from}&to=${addIsoDays(thisWeek, 6)}`, {
        cache: "no-store",
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((body as { error?: string }).error || "Konu geçmişi alınamadı")
      setData(body as Payload)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Konu geçmişi alınamadı")
    } finally {
      setLoading(false)
    }
  }, [span])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    closeRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onCloseRef.current()
    }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener("keydown", onKey)
    }
  }, [])

  const board = useMemo(
    () => (data ? buildTopicBoard(data.groups, data.entries, { today: data.today, pastWeeks: span, grade, query }) : null),
    [data, span, grade, query]
  )

  const exportExcel = async () => {
    if (!board) return
    setExporting(true)
    try {
      await downloadTopicHistoryExcel(board, grade ? `${grade}. sınıf` : "")
    } catch {
      notify("Excel oluşturulamadı")
    } finally {
      setExporting(false)
    }
  }

  // Mobil üst çubuğun altında kalmaması için sayfanın en üst katmanında çizilir
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ÖÇG konu geçmişi" className="fixed inset-0 z-[75] flex flex-col bg-white">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-200 px-3 py-2">
        <h2 className="mr-1 inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-gray-900">
          <History className="h-4 w-4 text-indigo-600" />
          ÖÇG konu geçmişi
        </h2>
        <Segmented label="Sınıf düzeyi" value={grade} onChange={setGrade} options={GRADE_OPTIONS} />
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="ÖÇG, konu veya öğretmen ara"
          className="min-w-48 flex-1 sm:max-w-72"
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Segmented<Span>
            label="Kaç haftalık geçmiş"
            value={span}
            onChange={setSpan}
            options={[
              { id: 4, label: "4 hafta" },
              { id: 8, label: "8 hafta" },
              { id: 12, label: "12 hafta" },
              { id: 0, label: "Tüm kayıtlar" },
            ]}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={exporting || !board?.groupCount}
            onClick={() => void exportExcel()}
            title="Görünen tabloyu Excel olarak indir"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Excel
          </Button>
          <button
            ref={closeRef}
            type="button"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-700"
            title="Kapat (Esc)"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
            Kapat (Esc)
          </button>
        </div>
      </div>

      {error ? (
        <EmptyState
          title={error}
          action={
            <Button size="sm" variant="outline" onClick={() => void load()}>
              Yeniden dene
            </Button>
          }
        />
      ) : !board ? (
        <LoadingState />
      ) : board.groupCount === 0 ? (
        <EmptyState title={query ? "Aramaya uyan ÖÇG yok" : "Bu aralıkta kayıt yok"} />
      ) : (
        <Board board={board} query={query} loading={loading} scrollKey={`${span}|${grade}|${query}`} />
      )}
    </div>,
    document.body
  )
}

const stickyCell = "sticky z-10 bg-white"

function Board({
  board,
  query,
  loading,
  scrollKey,
}: {
  board: ReturnType<typeof buildTopicBoard>
  query: string
  loading: boolean
  scrollKey: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  // En yeni haftalar sağda; sığmazsa onlar görünür açılsın. Filtre değişince başa dön.
  useLayoutEffect(() => {
    const el = ref.current
    if (el) el.scrollTo({ top: 0, left: el.scrollWidth })
  }, [scrollKey, board.weeks.length])

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="region"
      aria-label="ÖÇG konu geçmişi tablosu"
      className={cn("min-h-0 flex-1 overflow-auto focus-visible:outline-none", loading && "opacity-60")}
    >
      <table className="w-full table-fixed border-separate border-spacing-0 text-sm" style={{ minWidth: GROUP_W + board.weeks.length * WEEK_W }}>
        <colgroup>
          <col style={{ width: GROUP_W }} />
          {board.weeks.map((w) => (
            <col key={w} />
          ))}
        </colgroup>
        <thead>
          <tr style={{ height: HEAD_H }}>
            <th className="sticky left-0 top-0 z-40 border-b border-gray-300 bg-slate-800 px-3 text-left text-xs font-semibold text-white">
              ÖÇG
            </th>
            {board.weeks.map((w) => {
              const current = w === board.thisWeek
              return (
                <th
                  key={w}
                  title={formatWeek(w)}
                  className={cn(
                    "sticky top-0 z-30 whitespace-nowrap border-b border-r border-gray-300 px-2.5 text-left text-xs font-semibold text-white",
                    current ? "bg-indigo-600" : "bg-slate-800"
                  )}
                >
                  {shortDate(w)} – {shortDate(addIsoDays(w, 4))}
                  {current && <span className="ml-1 rounded-full bg-white/20 px-1.5 py-px text-[10px]">Bu hafta</span>}
                </th>
              )
            })}
          </tr>
        </thead>
        {board.sections.map((s) => (
          <SectionRows key={s.key} title={s.title} groups={s.groups} weeks={board.weeks} thisWeek={board.thisWeek} query={query} />
        ))}
      </table>
    </div>
  )
}

function SectionRows({
  title,
  groups,
  weeks,
  thisWeek,
  query,
}: {
  title: string
  groups: TopicBoardGroup[]
  weeks: string[]
  thisWeek: string
  query: string
}) {
  return (
    <>
      <tbody>
        <tr style={{ height: GRADE_H }}>
          <th
            colSpan={1 + weeks.length}
            className="sticky z-20 border-b border-indigo-200 bg-indigo-100 p-0 text-left"
            style={{ top: HEAD_H }}
          >
            <span className="sticky left-0 inline-flex items-baseline gap-2 px-3 text-sm font-bold text-indigo-950">
              {title}
              <span className="text-xs font-medium text-indigo-700">{groups.length} ÖÇG</span>
            </span>
          </th>
        </tr>
      </tbody>
      {groups.map((g) => (
        <tbody key={g.key} className="group/ocg">
          {g.rows.map((row, i) => {
            const last = i === g.rows.length - 1
            const line = last ? "border-b-2 border-b-slate-300" : "border-b border-b-gray-100"
            return (
              <tr key={row.key} className="align-top">
                {i === 0 && (
                  <th
                    rowSpan={g.rows.length}
                    scope="rowgroup"
                    className={cn(stickyCell, "left-0 border-b-2 border-r border-b-slate-300 border-r-gray-200 px-3 py-1.5 text-left font-normal")}
                  >
                    <div className="sticky" style={{ top: HEAD_H + GRADE_H + 8 }}>
                      <div className="break-words text-base font-bold leading-tight text-gray-900">
                        <Mark text={g.name} query={query} />
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-gray-500">
                        {g.showLevels && <div>{formatClubGradeLevels(g.gradeLevels)}</div>}
                        {g.studentCount > 0 ? `${g.studentCount} öğrenci` : g.active ? "" : "Silinmiş grup"}
                      </div>
                    </div>
                  </th>
                )}
                {weeks.map((w) => (
                  <td
                    key={w}
                    className={cn("border-r border-r-gray-100 px-2.5 py-1.5", line, w === thisWeek && "bg-indigo-50/50")}
                  >
                    <TopicCell row={row} entries={row.byWeek.get(w) ?? []} query={query} />
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      ))}
    </>
  )
}

function TopicCell({ row, entries, query }: { row: TopicBoardRow; entries: TopicEntry[]; query: string }) {
  const slot = (muted: boolean) => (
    <div className={cn("w-10 shrink-0 text-xs leading-snug tabular-nums", muted ? "text-gray-400" : "text-gray-600")}>
      <div className={muted ? undefined : "font-bold text-gray-900"}>{DAY_SHORT[row.dayOfWeek]}</div>
      {row.startTime}
    </div>
  )
  if (entries.length === 0) {
    return (
      <div className="flex gap-2">
        {slot(true)}
        <span className="text-xs text-gray-400">Kayıt yok</span>
      </div>
    )
  }
  return entries.map((e) => {
    const a = e.attendance
    const came = a ? a.present + a.late : 0
    return (
      <div
        key={`${e.sourceId}|${e.date}`}
        title={`${DAY_NAMES[e.dayOfWeek % 7]}, ${formatIsoDay(e.date)} ${e.startTime}–${e.endTime}`}
        className="flex gap-2 [&+&]:mt-1.5"
      >
        {slot(false)}
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              "break-words text-[13px] leading-snug",
              !e.topic ? "italic text-amber-700" : e.planned ? "italic text-gray-500" : "font-semibold text-gray-900"
            )}
          >
            <Mark text={e.topic ?? "Konu girilmemiş"} query={e.topic ? query : ""} />
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] leading-snug text-gray-500">
            <span className="font-medium text-gray-700">
              <Mark text={e.teacherName ?? "Öğretmen yok"} query={e.teacherName ? query : ""} />
            </span>
            {e.room && <span>{e.room}</span>}
            {e.topicSetByName && (
              <span className="inline-flex items-center gap-1" title="Konuyu giren">
                <UserPen className="h-3 w-3 shrink-0" aria-label="Konuyu giren" />
                {e.topicSetByName}
              </span>
            )}
            {a && (
              <span className="whitespace-nowrap text-emerald-700">
                {came}/{came + a.absent + a.excused} geldi
              </span>
            )}
            {e.planned && <span className="rounded bg-gray-200 px-1 font-medium text-gray-700">Planlanan</span>}
          </div>
        </div>
      </div>
    )
  })
}

/** Aranan metni işaretler */
function Mark({ text, query }: { text: string; query: string }) {
  const at = query ? foldSearch(text).indexOf(query) : -1
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-yellow-200 text-inherit">{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  )
}
