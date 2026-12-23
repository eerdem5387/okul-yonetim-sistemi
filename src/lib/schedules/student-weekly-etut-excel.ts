import type { Cell, CellRichTextValue, Workbook } from "exceljs"
import { DAY_NAMES } from "@/lib/schedules/lesson-slots"
import { addIsoDays, formatIsoDay, formatWeek, mondayOfIso } from "@/lib/schedules/weeks"

export type WeeklyEtutStudent = { id: string; name: string; grade: number; section: string | null }

export type WeeklyEtutRow = {
  studentId: string
  /** YYYY-AA-GG */
  date: string
  dayOfWeek: number
  startTime: string
  endTime: string
  kind: "STUDY_GROUP" | "CLUB" | "EXAM"
  title: string
  subtitle: string | null
  topic: string | null
  /** Denemede birden çok gözetmen virgülle gelir */
  teacherName: string | null
  /** Henüz yapılmadı: programdaki güncel konu */
  planned: boolean
}

const GRADES = [5, 6, 7, 8, 9, 10, 11, 12]
const collator = new Intl.Collator("tr", { numeric: true })
const solid = (argb: string) => ({ type: "pattern", pattern: "solid", fgColor: { argb } }) as const
const thin = { style: "thin", color: { argb: "FFCBD5E1" } } as const
const thick = { style: "medium", color: { argb: "FF64748B" } } as const
const KIND_FILL = {
  STUDY_GROUP: solid("FFF5F3FF"),
  CLUB: solid("FFECFDF5"),
  EXAM: solid("FFFFF1F2"),
} as const
const SLOT_WIDTH = 21

/** Hücredeki metnin sarılınca kaç satır tutacağı (Excel satır yüksekliğini kendisi ayarlamaz) */
const lineCount = (text: string, width: number) =>
  text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil((line.length * 1.1) / width)), 0)

/**
 * Öğrencilerin haftalık etüt programı: 5–12. sınıfların her biri ayrı sayfa.
 * Satır = öğrenci (birden çok haftada öğrenci × hafta), sütun = gün × etüt saati,
 * hücre = ÖÇG/kulüp adı, altında ÖÇG'nin konusu ve öğretmenin adı soyadı.
 */
export async function buildStudentWeeklyEtutWorkbook(
  weeks: string[],
  students: WeeklyEtutStudent[],
  rows: WeeklyEtutRow[]
): Promise<Workbook> {
  const ExcelJS = (await import("exceljs")).default
  const wb = new ExcelJS.Workbook()
  wb.creator = "Okul Yönetim Sistemi"
  wb.created = new Date()

  const multi = weeks.length > 1
  const byCell = new Map<string, WeeklyEtutRow[]>()
  for (const r of rows) {
    const key = `${r.studentId}|${r.date}|${r.startTime}–${r.endTime}`
    const list = byCell.get(key)
    if (list) list.push(r)
    else byCell.set(key, [r])
  }
  const range = multi
    ? `${formatWeek(weeks[0])} haftasından ${formatWeek(weeks[weeks.length - 1])} haftasına (${weeks.length} hafta)`
    : `${formatWeek(weeks[0])} haftası`

  for (const grade of GRADES) {
    const list = students
      .filter((s) => s.grade === grade)
      .sort(
        (a, b) =>
          Number(!a.section) - Number(!b.section) ||
          collator.compare(a.section ?? "", b.section ?? "") ||
          collator.compare(a.name, b.name)
      )
    const ids = new Set(list.map((s) => s.id))
    const gradeRows = rows.filter((r) => ids.has(r.studentId))
    const slots = [...new Set(gradeRows.map((r) => `${r.startTime}–${r.endTime}`))].sort()
    if (slots.length === 0) slots.push("Etüt")
    // Hafta sonu yalnızca etüt varsa
    const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => d <= 5 || gradeRows.some((r) => r.dayOfWeek === d))

    const lead = multi ? ["No", "Öğrenci", "Şube", "Hafta"] : ["No", "Öğrenci", "Şube"]
    const total = lead.length + days.length * slots.length
    const ws = wb.addWorksheet(`${grade}. Sınıf`, {
      views: [{ state: "frozen", ySplit: 4, xSplit: lead.length }],
      pageSetup: {
        orientation: "landscape",
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: "3:4",
        margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
      },
    })
    const leadWidths = multi ? [5, 26, 8, 17] : [5, 26, 8]
    ws.columns = [...leadWidths, ...Array(total - lead.length).fill(SLOT_WIDTH)].map((width) => ({ width }))

    ws.mergeCells(1, 1, 1, total)
    ws.getCell(1, 1).value = `${grade}. Sınıf · Öğrenci Haftalık Etüt Programı`
    ws.getCell(1, 1).font = { name: "Calibri", bold: true, size: 15, color: { argb: "FF0F172A" } }
    ws.getRow(1).height = 26
    ws.mergeCells(2, 1, 2, total)
    ws.getCell(2, 1).value = [
      range,
      `${list.length} öğrenci`,
      gradeRows.some((r) => r.planned) ? "İtalik konular: henüz yapılmamış etütlerin programdaki güncel konusu" : "",
    ]
      .filter(Boolean)
      .join(" · ")
    ws.getCell(2, 1).font = { name: "Calibri", size: 10, color: { argb: "FF64748B" } }

    const head = (cell: Cell, value: string, argb: string) => {
      cell.value = value
      cell.font = { name: "Calibri", bold: true, size: 11, color: { argb: "FFFFFFFF" } }
      cell.fill = solid(argb)
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
      cell.border = { top: thin, bottom: thin, left: thin, right: thin }
    }
    lead.forEach((label, i) => {
      ws.mergeCells(3, i + 1, 4, i + 1)
      head(ws.getCell(3, i + 1), label, "FF1E293B")
    })
    days.forEach((d, di) => {
      const first = lead.length + di * slots.length + 1
      if (slots.length > 1) ws.mergeCells(3, first, 3, first + slots.length - 1)
      const date = multi ? "" : ` · ${formatIsoDay(addIsoDays(weeks[0], d - 1))}`
      head(ws.getCell(3, first), `${DAY_NAMES[d % 7]}${date}`, "FF1E293B")
      slots.forEach((slot, si) => head(ws.getCell(4, first + si), slot, "FF475569"))
    })
    ws.getRow(3).height = 20
    ws.getRow(4).height = 18
    if (list.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: total } }

    let rowNo = 5
    list.forEach((student, index) => {
      weeks.forEach((week, wi) => {
        const row = ws.getRow(rowNo++)
        const top = wi === 0 && multi ? thick : thin
        const values = [index + 1, student.name, student.section ?? "—", ...(multi ? [formatWeek(week)] : [])]
        values.forEach((value, i) => {
          const cell = row.getCell(i + 1)
          cell.value = value
          cell.font = { name: "Calibri", size: 10, bold: i === 1 }
          cell.alignment = { vertical: "middle", horizontal: i === 1 ? "left" : "center", wrapText: true }
          cell.border = { top, bottom: thin, left: thin, right: thin }
        })
        let lines = Math.max(1, lineCount(student.name, leadWidths[1]))
        days.forEach((d, di) => {
          const date = addIsoDays(week, d - 1)
          slots.forEach((slot, si) => {
            const cell = row.getCell(lead.length + di * slots.length + si + 1)
            cell.border = { top, bottom: thin, left: si === 0 ? thick : thin, right: thin }
            cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
            const items = byCell.get(`${student.id}|${date}|${slot}`) ?? []
            if (items.length === 0) {
              cell.value = "—"
              cell.font = { name: "Calibri", size: 10, color: { argb: "FFCBD5E1" } }
              return
            }
            const richText: CellRichTextValue["richText"] = []
            items.forEach((item, n) => {
              const name = [item.title, item.kind === "CLUB" ? item.subtitle : null].filter(Boolean).join(" · ")
              richText.push({ text: `${n ? "\n" : ""}${name}`, font: { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F172A" } } })
              if (item.kind === "STUDY_GROUP") {
                richText.push({
                  text: `\n${item.topic || "Konu girilmemiş"}`,
                  font: { name: "Calibri", size: 9, italic: item.planned, color: { argb: item.topic ? "FF334155" : "FFB45309" } },
                })
              }
              if (item.teacherName) {
                richText.push({
                  text: `\n${item.teacherName}`,
                  font: { name: "Calibri", size: 9, bold: true, color: { argb: "FF4338CA" } },
                })
              }
            })
            cell.value = { richText }
            cell.fill = KIND_FILL[items[0].kind]
            lines = Math.max(lines, lineCount(richText.map((t) => t.text).join(""), SLOT_WIDTH))
          })
        })
        row.height = Math.min(400, Math.max(30, lines * 13.5 + 6))
      })
    })
    if (list.length === 0) {
      ws.mergeCells(5, 1, 5, total)
      ws.getCell(5, 1).value = "Bu sınıfta öğrenci yok"
      ws.getCell(5, 1).alignment = { horizontal: "center" }
    }
  }
  return wb
}

/** Dosya adı: "Öğrenci Etüt Programı 2026-12-14 - 2026-12-25.xlsx" */
export function studentWeeklyEtutFilename(from: string, to: string): string {
  return `Öğrenci Etüt Programı ${mondayOfIso(from)} - ${addIsoDays(mondayOfIso(to), 4)}.xlsx`
}
