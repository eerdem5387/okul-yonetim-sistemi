import { NextRequest, NextResponse } from "next/server"
import ExcelJS from "exceljs"
import { resolveActorWithPermission } from "@/lib/permissions"
import {
  KIND_LABELS,
  REPORT_KIND_OPTIONS,
  STATUS_LABELS,
  buildAttendanceReport,
  type ReportRecord,
  type ReportSession,
} from "@/lib/attendance/reports"
import { parseReportParams } from "../params"

export const dynamic = "force-dynamic"

const DAY_NAMES = ["", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]

function trDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-")
  return `${d}.${m}.${y}`
}

function trDateTime(iso: string | null): string {
  if (!iso) return ""
  return new Date(iso).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function styleSheet(ws: ExcelJS.Worksheet) {
  const header = ws.getRow(1)
  header.font = { bold: true, color: { argb: "FFFFFFFF" } }
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }
  header.alignment = { vertical: "middle" }
  header.height = 20
  ws.views = [{ state: "frozen", ySplit: 1 }]
  if (ws.columnCount > 0) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } }
  }
}

function sessionStatus(s: ReportSession): string {
  if (!s.taken) return s.pending ? "Bekliyor (henüz bitmedi)" : "Alınmadı"
  if (!s.planned) return "Alındı (program dışı)"
  return s.enteredLate ? "Alındı (geç girildi)" : "Alındı"
}

export async function GET(request: NextRequest) {
  const actor = await resolveActorWithPermission(request, "attendance_reports", "export")
  if (!actor) {
    return NextResponse.json({ error: "Excel indirme yetkiniz yok" }, { status: 403 })
  }

  const parsed = parseReportParams(request)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

  try {
    const report = await buildAttendanceReport(parsed.params)
    const wb = new ExcelJS.Workbook()
    wb.creator = "Okul Yönetim Sistemi"
    wb.created = new Date()

    // 1) Oturumlar
    const wsS = wb.addWorksheet("Oturumlar")
    wsS.columns = [
      { header: "Tarih", key: "date", width: 12 },
      { header: "Gün", key: "day", width: 11 },
      { header: "Saat", key: "time", width: 13 },
      { header: "Tür", key: "kind", width: 8 },
      { header: "Oturum", key: "title", width: 32 },
      { header: "Ayrıntı", key: "subtitle", width: 32 },
      { header: "Öğretmen", key: "teacher", width: 24 },
      { header: "Derslik", key: "room", width: 12 },
      { header: "Yoklama", key: "status", width: 22 },
      { header: "Liste", key: "roster", width: 8 },
      { header: "Geldi", key: "present", width: 8 },
      { header: "Gelmedi", key: "absent", width: 9 },
      { header: "Geç", key: "late", width: 7 },
      { header: "İzinli", key: "excused", width: 8 },
      { header: "Giriş zamanı", key: "entered", width: 18 },
      { header: "Son güncelleme", key: "updated", width: 18 },
    ]
    for (const s of report.sessions) {
      const row = wsS.addRow({
        date: trDate(s.date),
        day: DAY_NAMES[s.dayOfWeek] ?? "",
        time: `${s.startTime}–${s.endTime}`,
        kind: KIND_LABELS[s.kind],
        title: s.title,
        subtitle: s.subtitle,
        teacher: s.teacherName,
        room: s.room ?? "",
        status: sessionStatus(s),
        roster: s.rosterCount ?? "",
        present: s.taken ? s.counts.PRESENT : "",
        absent: s.taken ? s.counts.ABSENT : "",
        late: s.taken ? s.counts.LATE : "",
        excused: s.taken ? s.counts.EXCUSED : "",
        entered: trDateTime(s.enteredAt),
        updated: s.updatedAt && s.updatedAt !== s.enteredAt ? trDateTime(s.updatedAt) : "",
      })
      if (!s.taken && !s.pending) {
        row.getCell("status").font = { bold: true, color: { argb: "FFB91C1C" } }
      } else if (s.enteredLate) {
        row.getCell("status").font = { color: { argb: "FFB45309" } }
      }
    }
    styleSheet(wsS)

    // 2) Yoklama kayıtları (öğrenci bazında)
    const wsR = wb.addWorksheet("Yoklama Kayıtları")
    wsR.columns = [
      { header: "Tarih", key: "date", width: 12 },
      { header: "Saat", key: "time", width: 13 },
      { header: "Tür", key: "kind", width: 8 },
      { header: "Oturum", key: "session", width: 32 },
      { header: "Öğretmen", key: "teacher", width: 24 },
      { header: "Öğrenci", key: "student", width: 28 },
      { header: "Sınıf", key: "grade", width: 12 },
      { header: "Durum", key: "status", width: 11 },
      { header: "Not", key: "note", width: 30 },
    ]
    const statusColor: Record<string, string> = {
      ABSENT: "FFB91C1C",
      LATE: "FFB45309",
      EXCUSED: "FF0369A1",
    }
    for (const r of report.records) {
      const row = wsR.addRow({
        date: trDate(r.date),
        time: `${r.startTime}–${r.endTime}`,
        kind: KIND_LABELS[r.kind],
        session: r.sessionTitle,
        teacher: r.teacherName,
        student: r.studentName,
        grade: r.grade,
        status: STATUS_LABELS[r.status],
        note: r.note ?? "",
      })
      const c = statusColor[r.status]
      if (c) row.getCell("status").font = { bold: true, color: { argb: c } }
    }
    styleSheet(wsR)

    // 3) Öğrenci özeti
    const byStudent = new Map<string, { name: string; grade: string; rows: ReportRecord[] }>()
    for (const r of report.records) {
      const e = byStudent.get(r.studentId) ?? { name: r.studentName, grade: r.grade, rows: [] }
      e.rows.push(r)
      byStudent.set(r.studentId, e)
    }
    const wsSt = wb.addWorksheet("Öğrenci Özeti")
    wsSt.columns = [
      { header: "Öğrenci", key: "student", width: 28 },
      { header: "Sınıf", key: "grade", width: 12 },
      { header: "Yoklama sayısı", key: "total", width: 15 },
      { header: "Geldi", key: "present", width: 8 },
      { header: "Gelmedi", key: "absent", width: 9 },
      { header: "Geç", key: "late", width: 7 },
      { header: "İzinli", key: "excused", width: 8 },
      { header: "Gelmeme oranı", key: "rate", width: 14 },
      { header: "Gelmediği oturumlar", key: "list", width: 70 },
    ]
    const studentRows = [...byStudent.values()]
      .map((e) => {
        const n = (st: string) => e.rows.filter((r) => r.status === st).length
        const absentRows = e.rows.filter((r) => r.status === "ABSENT")
        return {
          student: e.name,
          grade: e.grade,
          total: e.rows.length,
          present: n("PRESENT"),
          absent: absentRows.length,
          late: n("LATE"),
          excused: n("EXCUSED"),
          rate: e.rows.length ? absentRows.length / e.rows.length : 0,
          list: absentRows
            .map((r) => `${trDate(r.date)} ${r.startTime} ${r.sessionTitle}`)
            .join("; "),
        }
      })
      .sort((a, b) => b.absent - a.absent || a.student.localeCompare(b.student, "tr"))
    for (const r of studentRows) wsSt.addRow(r)
    wsSt.getColumn("rate").numFmt = "0%"
    styleSheet(wsSt)

    // 4) Öğretmen özeti
    const byTeacher = new Map<string, { planned: number; taken: number; missing: number; late: number }>()
    for (const s of report.sessions) {
      const e = byTeacher.get(s.teacherName) ?? { planned: 0, taken: 0, missing: 0, late: 0 }
      if (s.planned) e.planned++
      if (s.taken) e.taken++
      if (!s.taken && !s.pending) e.missing++
      if (s.enteredLate) e.late++
      byTeacher.set(s.teacherName, e)
    }
    const wsT = wb.addWorksheet("Öğretmen Özeti")
    wsT.columns = [
      { header: "Öğretmen", key: "teacher", width: 26 },
      { header: "Planlanan oturum", key: "planned", width: 17 },
      { header: "Yoklama alınan", key: "taken", width: 15 },
      { header: "Alınmayan", key: "missing", width: 11 },
      { header: "Geç girilen", key: "late", width: 12 },
      { header: "Alınma oranı", key: "rate", width: 13 },
    ]
    for (const [teacher, e] of [...byTeacher.entries()].sort(
      (a, b) => b[1].missing - a[1].missing || a[0].localeCompare(b[0], "tr")
    )) {
      wsT.addRow({
        teacher,
        ...e,
        rate: e.planned ? Math.min(1, e.taken / e.planned) : "",
      })
    }
    wsT.getColumn("rate").numFmt = "0%"
    styleSheet(wsT)

    // 5) Bilgi
    const wsI = wb.addWorksheet("Bilgi")
    wsI.addRows([
      ["Tarih aralığı", `${trDate(report.dateFrom)} – ${trDate(report.dateTo)}`],
      ["Tür", REPORT_KIND_OPTIONS.find((o) => o.id === report.kind)?.label ?? report.kind],
      ["Oluşturma", trDateTime(new Date().toISOString())],
      ["Tatil (planlanandan düşüldü)", report.holidays.map((h) => h.name).join(", ") || "—"],
      [
        "Not",
        "Planlanan oturumlar bugünkü programdan türetilir; program sonradan değiştiyse geçmiş günlerde küçük farklar olabilir.",
      ],
    ])
    wsI.getColumn(1).width = 30
    wsI.getColumn(1).font = { bold: true }
    wsI.getColumn(2).width = 90

    const buffer = await wb.xlsx.writeBuffer()
    const filename = `yoklamalar_${report.dateFrom}_${report.dateTo}.xlsx`
    return new NextResponse(buffer as ArrayBuffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    })
  } catch (error) {
    console.error("Error exporting attendance report:", error)
    return NextResponse.json({ error: "Excel dosyası hazırlanamadı" }, { status: 500 })
  }
}
