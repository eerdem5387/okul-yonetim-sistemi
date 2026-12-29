import { formatClubGradeLevels } from "@/lib/club-grade-levels"
import { DAY_NAMES } from "@/lib/schedules/lesson-slots"
import type { TopicBoard } from "@/lib/schedules/topic-history-board"
import { formatWeek } from "@/lib/schedules/weeks"

const solid = (argb: string) => ({ type: "pattern", pattern: "solid", fgColor: { argb } }) as const
const thin = { style: "thin", color: { argb: "FFCBD5E1" } } as const

/** Ekrandaki tablo ("Haftalar") ve her etüdün ayrıntısı ("Kayıtlar") */
export async function buildTopicHistoryWorkbook(board: TopicBoard) {
  const ExcelJS = (await import("exceljs")).default
  const wb = new ExcelJS.Workbook()
  wb.creator = "Okul Yönetim Sistemi"

  const grid = wb.addWorksheet("Haftalar", {
    views: [{ state: "frozen", ySplit: 1, xSplit: 5 }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" },
  })
  grid.columns = [10, 24, 12, 8, 24, ...board.weeks.map(() => 34)].map((width) => ({ width }))
  grid.addRow(["Sınıf", "ÖÇG", "Gün", "Saat", "Öğretmen", ...board.weeks.map((w) => formatWeek(w))])

  const list = wb.addWorksheet("Kayıtlar", { views: [{ state: "frozen", ySplit: 1 }] })
  list.columns = [12, 11, 13, 32, 16, 48, 22, 24, 18, 9, 8, 10, 14].map((width) => ({ width }))
  list.addRow(["Tarih", "Gün", "Saat", "Grup", "Düzey", "Konu", "Konuyu giren", "Öğretmen", "Derslik", "Öğrenci", "Gelen", "Gelmeyen", "Durum"])

  for (const s of board.sections) {
    for (const g of s.groups) {
      for (const r of g.rows) {
        const cells = board.weeks.map((w) =>
          (r.byWeek.get(w) ?? [])
            .map((e) =>
              [
                e.topic ?? "Konu girilmemiş",
                e.planned ? " (planlanan)" : "",
                e.teacherName && e.teacherName !== r.teacherName ? ` — ${e.teacherName}` : "",
              ].join("")
            )
            .join("\n")
        )
        const row = grid.addRow([s.title, g.name, DAY_NAMES[r.dayOfWeek % 7], r.startTime, r.teacherName ?? "", ...cells])
        row.height = Math.max(16, 14 * Math.max(...cells.map((c) => c.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 30)), 0))))
        row.eachCell({ includeEmpty: true }, (c) => {
          c.alignment = { vertical: "top", wrapText: true }
          c.border = { top: r === g.rows[0] ? { style: "medium", color: { argb: "FF64748B" } } : thin, bottom: thin, left: thin, right: thin }
        })
        row.getCell(2).font = { bold: true }
        for (const e of [...r.byWeek.values()].flat()) {
          const a = e.attendance
          list.addRow([
            new Date(`${e.date}T00:00:00Z`),
            DAY_NAMES[e.dayOfWeek % 7],
            `${e.startTime}–${e.endTime}`,
            g.name,
            formatClubGradeLevels(g.gradeLevels),
            e.topic ?? "",
            e.topicSetByName ?? "",
            e.teacherName ?? "",
            e.room ?? "",
            e.studentCount,
            a ? a.present + a.late : null,
            a ? a.absent + a.excused : null,
            e.planned ? "Planlanan" : a ? "Yoklama alındı" : "İşlendi",
          ])
        }
      }
    }
  }
  list.getColumn(1).numFmt = "dd.mm.yyyy"
  for (const ws of [grid, list]) {
    ws.getRow(1).eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } }
      c.fill = solid("FF1E293B")
      c.alignment = { vertical: "middle", wrapText: true }
    })
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } }
  }
  return wb
}

export async function downloadTopicHistoryExcel(board: TopicBoard, scope: string) {
  const wb = await buildTopicHistoryWorkbook(board)
  const blob = new Blob([await wb.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `ÖÇG Konu Geçmişi${scope ? ` ${scope}` : ""} ${board.weeks[0]} - ${board.thisWeek}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
