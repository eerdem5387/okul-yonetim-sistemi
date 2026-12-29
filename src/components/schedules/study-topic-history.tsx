"use client"

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Download, Loader2, Maximize2, Minimize2, UserPen } from "lucide-react"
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
  type TopicEntry,
  type TopicGroup,
} from "@/lib/schedules/topic-history-board"
import { downloadTopicHistoryExcel } from "@/lib/schedules/topic-history-excel"
import { isoDateTR } from "@/lib/dates"
import { addIsoDays, formatIsoDay, formatWeek, mondayOfIso } from "@/lib/schedules/weeks"

type Payload = { today: string; firstDate: string | null; groups: TopicGroup[]; entries: TopicEntry[] }

const GRADE_OPTIONS = [{ id: 0, label: "Tümü" }, ...CLUB_GRADE_LEVELS.map((n) => ({ id: n as number, label: `${n}.` }))]
/** Sunucu tek istekte en fazla 400 gün okur */
const MAX_WEEKS = 56
/** Tatil haftaları sütun olmaz; yine de istenen sayıda dolu hafta çıksın diye fazladan okunan hafta */
const SPARE_WEEKS = 4
/** Sabit satır yükseklikleri: yapışkan başlıklar üst üste binmesin */
const HEAD_H = 44
const GRADE_H = 34
/** 4 geçmiş hafta + bu hafta dizüstü ekranında yatay kaydırmadan sığar */
const WEEK_W = 155

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`))

type Span = 4 | 8 | 12 | 0

/**
 * ÖÇG konu geçmişi: tek tablo. Satır = ÖÇG'nin haftalık etüt saati, sütun = hafta, hücre = işlenen konu.
 * ÖÇG'ler sınıf düzeyine göre bölümlenir; grup adı, ders ve hafta başlıkları kaydırırken sabit kalır.
 */
export function StudyTopicHistory() {
  const [span, setSpan] = useState<Span>(4)
  const [grade, setGrade] = useState<number>(0)
  const [search, setSearch] = useState("")
  const query = useDeferredValue(foldSearch(search.trim()))
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [exporting, setExporting] = useState(false)
  const [full, setFull] = useState(false)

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
    if (!full) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false)
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener("keydown", onKey)
    }
  }, [full])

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

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden bg-white",
        full ? "fixed inset-0 z-[75] !m-0" : "rounded-2xl shadow-sm"
      )}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-200 p-2.5">
        <span className="pl-1 text-xs font-semibold text-gray-600">Sınıf</span>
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
              { id: 0, label: "Tümü" },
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
          <Button
            size="sm"
            variant="outline"
            onClick={() => setFull((v) => !v)}
            title={full ? "Küçült (Esc)" : "Tabloyu tüm ekrana yay"}
            aria-label={full ? "Küçült" : "Tabloyu tüm ekrana yay"}
          >
            {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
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
        <Board board={board} query={query} full={full} loading={loading} scrollKey={`${span}|${grade}|${query}`} />
      )}
    </div>
  )
}

const stickyCell = "sticky z-10 bg-white"

function Board({
  board,
  query,
  full,
  loading,
  scrollKey,
}: {
  board: ReturnType<typeof buildTopicBoard>
  query: string
  full: boolean
  loading: boolean
  scrollKey: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(560)

  // Tablo pencerenin kalanını tam doldursun: sayfa değil, yalnızca tablo kayar
  useLayoutEffect(() => {
    if (full) return
    const measure = () => {
      const el = ref.current
      if (!el) return
      let scrolled = window.scrollY
      for (let p = el.parentElement; p; p = p.parentElement) if (p !== document.documentElement) scrolled += p.scrollTop
      setHeight(Math.max(420, Math.floor(window.innerHeight - el.getBoundingClientRect().top - scrolled - 20)))
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [full])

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
      className={cn("overflow-auto focus-visible:outline-none", full && "min-h-0 flex-1", loading && "opacity-60")}
      style={full ? undefined : { height }}
    >
      <table className="w-full table-fixed border-separate border-spacing-0 text-sm" style={{ minWidth: 280 + board.weeks.length * WEEK_W }}>
        <colgroup>
          <col style={{ width: 110 }} />
          <col style={{ width: 170 }} />
          {board.weeks.map((w) => (
            <col key={w} />
          ))}
        </colgroup>
        <thead>
          <tr style={{ height: HEAD_H }}>
            <th className="sticky left-0 top-0 z-40 border-b border-gray-300 bg-slate-800 px-3 text-left text-xs font-semibold text-white">
              ÖÇG
            </th>
            <th className="sticky top-0 z-30 border-b border-r border-gray-300 bg-slate-800 px-3 text-left text-xs font-semibold text-white sm:left-[110px] sm:z-40">
              Etüt · Öğretmen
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
            colSpan={2 + weeks.length}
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
                <td className={cn("border-r border-r-gray-300 bg-white px-3 py-1.5 sm:sticky sm:left-[110px] sm:z-10", line)}>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-gray-900">
                      {DAY_SHORT[row.dayOfWeek]} {row.startTime}
                    </span>
                    {row.room && <span className="text-[11px] text-gray-500">{row.room}</span>}
                  </div>
                  <div className="text-xs leading-snug text-gray-700">
                    <Mark text={row.teacherName ?? "Öğretmen yok"} query={query} />
                  </div>
                </td>
                {weeks.map((w) => (
                  <td
                    key={w}
                    className={cn("border-r border-r-gray-100 px-2.5 py-1.5", line, w === thisWeek && "bg-indigo-50/50")}
                  >
                    <TopicCell entries={row.byWeek.get(w) ?? []} teacherName={row.teacherName} query={query} />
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

function TopicCell({ entries, teacherName, query }: { entries: TopicEntry[]; teacherName: string | null; query: string }) {
  if (entries.length === 0) return <span className="text-gray-300">—</span>
  return entries.map((e) => {
    const a = e.attendance
    const came = a ? a.present + a.late : 0
    const title = [
      `${DAY_NAMES[e.dayOfWeek % 7]}, ${formatIsoDay(e.date)} ${e.startTime}–${e.endTime}`,
      e.teacherName,
      e.room,
      e.topicSetByName ? `Konuyu giren: ${e.topicSetByName}` : "",
      a ? `Yoklama: ${came}/${came + a.absent + a.excused} geldi` : "",
    ]
      .filter(Boolean)
      .join("\n")
    return (
      <div key={`${e.sourceId}|${e.date}`} title={title} className="[&+&]:mt-1.5">
        <div
          className={cn(
            "break-words text-[13px] leading-snug",
            !e.topic ? "italic text-amber-700" : e.planned ? "italic text-gray-500" : "font-medium text-gray-900"
          )}
        >
          <Mark text={e.topic ?? "Konu girilmemiş"} query={e.topic ? query : ""} />
        </div>
        {/* Öğretmen o hafta farklıysa hücrede belirt */}
        {e.teacherName && e.teacherName !== teacherName && (
          <div className="text-[11px] font-medium text-sky-800">
            <Mark text={e.teacherName} query={query} />
          </div>
        )}
        {(e.planned || e.topicSetByName || a) && (
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-gray-500">
            {e.planned && <span className="rounded bg-gray-200 px-1 font-medium text-gray-700">Planlanan</span>}
            {e.topicSetByName && (
              <span className="inline-flex items-center gap-1">
                <UserPen className="h-3 w-3 shrink-0" aria-label="Konuyu giren" />
                {e.topicSetByName}
              </span>
            )}
            {a && (
              <span className="whitespace-nowrap text-emerald-700">
                {came}/{came + a.absent + a.excused} geldi
              </span>
            )}
          </div>
        )}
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
