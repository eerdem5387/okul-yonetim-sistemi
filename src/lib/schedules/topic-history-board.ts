import { normalizeClubGradeLevels } from "@/lib/club-grade-levels"
import { mondayOfIso } from "@/lib/schedules/weeks"

/** /api/study-groups/topic-history kaydı */
export type TopicEntry = {
  date: string
  dayOfWeek: number
  startTime: string
  endTime: string
  sourceId: string
  groupKey: string
  topic: string | null
  /** Konuyu programa giren personel */
  topicSetByName: string | null
  teacherName: string | null
  room: string | null
  studentCount: number
  attendance: { present: number; absent: number; late: number; excused: number } | null
  planned: boolean
}

export type TopicGroup = { key: string; name: string; gradeLevels: number[]; studentCount: number; active: boolean }

/** Grubun haftada aynı gün ve saatte tekrarlanan etüdü */
export type TopicBoardRow = {
  key: string
  dayOfWeek: number
  startTime: string
  endTime: string
  /** En son haftadaki öğretmen ve derslik */
  teacherName: string | null
  room: string | null
  byWeek: Map<string, TopicEntry[]>
}

export type TopicBoardGroup = TopicGroup & { rows: TopicBoardRow[]; showLevels: boolean }

export type TopicBoard = {
  /** Pazartesiler, eskiden yeniye */
  weeks: string[]
  thisWeek: string
  groupCount: number
  sections: Array<{ key: string; title: string; groups: TopicBoardGroup[] }>
}

/**
 * Tabloda gösterilen ilk hafta. 7–11 Aralık 2026 kayıtları eksik tutulduğu için okulun isteğiyle
 * gösterilmez; veriler silinmedi.
 */
const FIRST_SHOWN_WEEK = "2026-12-14"

/** Arama için küçük harf; I/ı/İ/i aynı sayılır. Harf sayısı değişmez (eşleşme konumu metinde kullanılabilsin). */
export const foldSearch = (s: string | null) =>
  Array.from((s ?? "").replace(/[Iıİ]/g, "i"), (c) => {
    const l = c.toLocaleLowerCase("tr-TR")
    return l.length === c.length ? l : c
  }).join("")

/**
 * ÖÇG × hafta tablosu. `pastWeeks`: bu haftadan önce kaydı olan kaç hafta (0 = hepsi).
 * `grade` 0 ise tüm düzeyler; birden çok düzeyli grup en küçük düzeyinin bölümünde bir kez çıkar.
 * `query`: grup adı uyarsa grubun tamamı, yoksa yalnızca konusu/öğretmeni uyan satırlar kalır.
 */
export function buildTopicBoard(
  groups: TopicGroup[],
  entries: TopicEntry[],
  opts: { today: string; pastWeeks: number; grade: number; query: string }
): TopicBoard {
  const thisWeek = mondayOfIso(opts.today)
  const past = [...new Set(entries.map((e) => mondayOfIso(e.date)))].filter((w) => w >= FIRST_SHOWN_WEEK && w < thisWeek).sort()
  const weeks = [...(opts.pastWeeks ? past.slice(-opts.pastWeeks) : past), thisWeek]
  const shown = new Set(weeks)

  const byGroup = new Map<string, Map<string, TopicBoardRow>>()
  // Tarih sırasıyla: satırın öğretmeni/dersliği en son haftadan kalır
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const week = mondayOfIso(e.date)
    if (!shown.has(week)) continue
    let rows = byGroup.get(e.groupKey)
    if (!rows) byGroup.set(e.groupKey, (rows = new Map()))
    const key = `${e.dayOfWeek}|${e.startTime}`
    let row = rows.get(key)
    if (!row) {
      row = { key, dayOfWeek: e.dayOfWeek, startTime: e.startTime, endTime: e.endTime, teacherName: null, room: null, byWeek: new Map() }
      rows.set(key, row)
    }
    row.teacherName = e.teacherName ?? row.teacherName
    row.room = e.room ?? row.room
    row.byWeek.set(week, [...(row.byWeek.get(week) ?? []), e])
  }

  const bySection = new Map<number, TopicBoardGroup[]>()
  for (const g of groups) {
    const found = byGroup.get(g.key)
    if (!found) continue
    const levels = normalizeClubGradeLevels(g.gradeLevels)
    if (opts.grade && levels.length > 0 && !levels.includes(opts.grade)) continue
    let rows = [...found.values()].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
    if (opts.query && !foldSearch(g.name).includes(opts.query)) {
      rows = rows.filter(
        (r) =>
          foldSearch(r.teacherName).includes(opts.query) ||
          [...r.byWeek.values()].flat().some((e) => foldSearch(e.topic).includes(opts.query) || foldSearch(e.teacherName).includes(opts.query))
      )
    }
    if (rows.length === 0) continue
    // Düzeyi olmayan gruplar en sonda "Diğer" altında
    const section = levels.length === 0 ? 99 : opts.grade || levels[0]
    bySection.set(section, [...(bySection.get(section) ?? []), { ...g, rows, showLevels: levels.length > 1 }])
  }

  const collator = new Intl.Collator("tr", { numeric: true })
  const sections = [...bySection.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, list]) => ({
      key: String(n),
      title: n === 99 ? "Diğer" : `${n}. Sınıf`,
      groups: list.sort((a, b) => collator.compare(a.name, b.name)),
    }))
  return { weeks, thisWeek, groupCount: sections.reduce((n, s) => n + s.groups.length, 0), sections }
}
