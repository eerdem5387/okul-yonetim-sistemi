/** Öğrenci etüt matrisi hücre öğesi (API: /api/schedules/student-etut-matrix). */
export type MatrixDayItem = {
  key: string
  kind: "CLUB" | "STUDY_GROUP" | "GRADE_EXAM"
  label: string
  startTime: string
  endTime: string
  clubGroupId: string | null
  studyGroupId: string | null
  scheduleOrSessionId: string
  teacher?: string | null
  room?: string | null
}

export type MatrixCellEntry = {
  item: MatrixDayItem
  /** Arka arkaya aynı etkinlik kaç etüt sürüyor */
  count: number
}

/** "Kulüp Adı · Grup" → kısa gösterim */
export function shortLabel(label: string): string {
  return label.replace(/\s*·\s*/g, " · ")
}

/** "Öğretmen · Derslik" satırı; ikisi de yoksa boş. */
export function itemMeta(item: MatrixDayItem): string {
  return [item.teacher, item.room].filter((x) => x && x.trim()).join(" · ")
}

/**
 * Aynı gün arka arkaya gelen aynı etkinliği (ör. iki etüt süren kulüp) tek satırda toplar.
 * Çakışmalı hücrede her öğe ayrı gösterilmeli; orada çağırmayın.
 */
export function groupCellItems(items: MatrixDayItem[]): MatrixCellEntry[] {
  const out: MatrixCellEntry[] = []
  for (const item of items) {
    const prev = out[out.length - 1]
    if (
      prev &&
      prev.item.kind === item.kind &&
      prev.item.label === item.label &&
      (prev.item.teacher ?? "") === (item.teacher ?? "") &&
      (prev.item.room ?? "") === (item.room ?? "")
    ) {
      prev.count += 1
    } else {
      out.push({ item, count: 1 })
    }
  }
  return out
}
