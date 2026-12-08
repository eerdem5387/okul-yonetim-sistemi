import ExcelJS from "exceljs"
import { prisma } from "@/lib/prisma"
import { DAY_NAMES } from "@/lib/schedules/lesson-slots"

/**
 * Günlük kulüp panosu (okul girişindeki ekranda yansıtılan tablo):
 * "ÇARŞAMBA KULÜP PROGRAMI" başlığı, her kulüp bir sütun —
 * kulüp adı / öğretmen / derslik / (saat farklıysa saat) ve altında öğrenciler.
 * Öğrenci listesi ders programındaki yoklama listesiyle aynı kuralla çıkar:
 * grubun öğrencileri (grup yoksa kulüp üyeleri) − o saatten muaf tutulanlar.
 */

type BoardColumn = {
  startTime: string
  title: string
  teacher: string
  room: string
  time: string
  students: string[]
}

const studentSelect = { id: true, firstName: true, lastName: true } as const

function fullName(p: { firstName: string; lastName: string } | null | undefined): string {
  return p ? `${p.firstName} ${p.lastName}`.replace(/\s+/g, " ").trim() : ""
}

function upperTr(value: string): string {
  // "i̇" (i + birleşik nokta) gibi girişlerde büyük harfte fazladan nokta kalmasın
  return value.normalize("NFC").toLocaleUpperCase("tr-TR").replace(/\u0307/g, "")
}

async function loadBoardColumns(dayOfWeek: number): Promise<BoardColumn[]> {
  const rows = await prisma.clubSchedule.findMany({
    where: {
      dayOfWeek,
      isActive: true,
      OR: [{ clubGroupId: null }, { clubGroup: { isActive: true } }],
    },
    select: {
      clubId: true,
      clubGroupId: true,
      startTime: true,
      endTime: true,
      room: true,
      instructor: { select: { firstName: true, lastName: true } },
      club: {
        select: {
          name: true,
          instructor: { select: { firstName: true, lastName: true } },
          selections: { select: { student: { select: studentSelect } } },
        },
      },
      clubGroup: {
        select: { name: true, students: { select: { student: { select: studentSelect } } } },
      },
      exclusions: { select: { studentId: true } },
    },
    orderBy: [{ startTime: "asc" }],
  })

  // Bir kulüp (grup) gün içinde birden fazla saatte olabilir (ör. 16:10 ve 16:50):
  // panoda tek sütunda toplanır; saatler, öğretmenler, derslikler ve öğrenciler birleşir.
  type Acc = {
    title: string
    teachers: string[]
    rooms: string[]
    slots: string[]
    firstStart: string
    students: Map<string, { firstName: string; lastName: string }>
  }
  const byKey = new Map<string, Acc>()
  const addUnique = (list: string[], value: string) => {
    if (value && !list.includes(value)) list.push(value)
  }

  for (const row of rows) {
    const key = row.clubGroupId ?? `club:${row.clubId}`
    let acc = byKey.get(key)
    if (!acc) {
      const clubName = row.club.name.trim()
      const groupName = row.clubGroup?.name?.trim()
      acc = {
        // Kulüp adı girildiği gibi (İngilizce adlar Türkçe büyük harfle bozulmasın)
        title: groupName && groupName !== clubName ? `${clubName} (${groupName})` : clubName,
        teachers: [],
        rooms: [],
        slots: [],
        firstStart: row.startTime,
        students: new Map(),
      }
      byKey.set(key, acc)
    }
    addUnique(acc.teachers, upperTr(fullName(row.instructor ?? row.club.instructor)))
    addUnique(acc.rooms, upperTr(row.room?.trim() || ""))
    addUnique(acc.slots, `${row.startTime}–${row.endTime}`)

    const members = row.clubGroup
      ? row.clubGroup.students.map((m) => m.student)
      : row.club.selections.map((m) => m.student)
    const excluded = new Set(row.exclusions.map((e) => e.studentId))
    for (const st of members) {
      if (!excluded.has(st.id)) acc.students.set(st.id, st)
    }
  }

  const columns: BoardColumn[] = [...byKey.values()].map((acc) => ({
    startTime: acc.firstStart,
    title: acc.title,
    teacher: acc.teachers.join(" / ") || "-",
    room: acc.rooms.join(" / ") || "-",
    time: acc.slots.join(" / "),
    students: [...acc.students.values()]
      .sort(
        (a, b) =>
          a.lastName.localeCompare(b.lastName, "tr", { sensitivity: "base" }) ||
          a.firstName.localeCompare(b.firstName, "tr", { sensitivity: "base" })
      )
      .map((st) => fullName(st)),
  }))

  // Saate, sonra kulüp adına göre
  columns.sort(
    (a, b) =>
      a.startTime.localeCompare(b.startTime) ||
      a.title.localeCompare(b.title, "tr", { sensitivity: "base" })
  )
  return columns
}

const border: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF000000" } },
  left: { style: "thin", color: { argb: "FF000000" } },
  bottom: { style: "thin", color: { argb: "FF000000" } },
  right: { style: "thin", color: { argb: "FF000000" } },
}

function headerCell(cell: ExcelJS.Cell, value: string, size: number) {
  cell.value = value
  cell.font = { bold: true, size, name: "Calibri" }
  cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
  cell.border = border
}

/** Seçilen günün kulüp panosu (xlsx). dayOfWeek: 1 = Pazartesi … 7 = Pazar */
export async function generateDailyClubBoardExcel(
  dayOfWeek: number
): Promise<{ buffer: Buffer; dayName: string; columnCount: number }> {
  return renderBoard(dayOfWeek, await loadBoardColumns(dayOfWeek), { label: "KULÜP", sheet: "Kulüpleri", empty: "kulüp" })
}

/** Seçilen günün ÖÇG panosu (xlsx): her grup bir sütun — grup / öğretmen / derslik (/ saat) ve öğrenciler */
export async function generateDailyStudyGroupBoardExcel(
  dayOfWeek: number
): Promise<{ buffer: Buffer; dayName: string; columnCount: number }> {
  return renderBoard(dayOfWeek, await loadStudyGroupColumns(dayOfWeek), { label: "ÖÇG", sheet: "ÖÇG", empty: "ÖÇG" })
}

async function loadStudyGroupColumns(dayOfWeek: number): Promise<BoardColumn[]> {
  const rows = await prisma.studyGroupSession.findMany({
    where: { dayOfWeek, isActive: true, studyGroup: { isActive: true } },
    select: {
      studyGroupId: true,
      startTime: true,
      endTime: true,
      room: true,
      teacher: { select: { firstName: true, lastName: true } },
      studyGroup: { select: { name: true, students: { select: { student: { select: studentSelect } } } } },
    },
    orderBy: [{ startTime: "asc" }],
  })

  // Aynı grup gün içinde birden fazla saatte olabilir: tek sütunda birleşir
  type Acc = { title: string; teachers: string[]; rooms: string[]; slots: string[]; firstStart: string; students: Map<string, { firstName: string; lastName: string }> }
  const byGroup = new Map<string, Acc>()
  const addUnique = (list: string[], value: string) => {
    if (value && !list.includes(value)) list.push(value)
  }
  for (const row of rows) {
    let acc = byGroup.get(row.studyGroupId)
    if (!acc) {
      acc = { title: row.studyGroup.name.trim(), teachers: [], rooms: [], slots: [], firstStart: row.startTime, students: new Map() }
      byGroup.set(row.studyGroupId, acc)
    }
    addUnique(acc.teachers, upperTr(fullName(row.teacher)))
    addUnique(acc.rooms, upperTr(row.room?.trim() || ""))
    addUnique(acc.slots, `${row.startTime}–${row.endTime}`)
    for (const m of row.studyGroup.students) acc.students.set(m.student.id, m.student)
  }
  return finalizeColumns([...byGroup.values()])
}

function finalizeColumns(
  accs: { title: string; teachers: string[]; rooms: string[]; slots: string[]; firstStart: string; students: Map<string, { firstName: string; lastName: string }> }[]
): BoardColumn[] {
  const columns = accs.map((acc) => ({
    startTime: acc.firstStart,
    title: acc.title,
    teacher: acc.teachers.join(" / ") || "-",
    room: acc.rooms.join(" / ") || "-",
    time: acc.slots.join(" / "),
    students: [...acc.students.values()]
      .sort(
        (a, b) =>
          a.lastName.localeCompare(b.lastName, "tr", { sensitivity: "base" }) ||
          a.firstName.localeCompare(b.firstName, "tr", { sensitivity: "base" })
      )
      .map((st) => fullName(st)),
  }))
  columns.sort(
    (a, b) =>
      a.startTime.localeCompare(b.startTime) ||
      a.title.localeCompare(b.title, "tr", { sensitivity: "base", numeric: true })
  )
  return columns
}

async function renderBoard(
  dayOfWeek: number,
  columns: BoardColumn[],
  text: { label: string; sheet: string; empty: string }
): Promise<{ buffer: Buffer; dayName: string; columnCount: number }> {
  const dayName = DAY_NAMES[dayOfWeek % 7] ?? `Gün ${dayOfWeek}`

  // Saatler aynıysa başlıkta, farklıysa her sütunda ayrı satırda gösterilir
  const times = [...new Set(columns.map((c) => c.time))]
  const sharedTime = times.length === 1 ? times[0] : null
  const showTimeRow = times.length > 1

  const workbook = new ExcelJS.Workbook()
  workbook.creator = "Levent Yönetim"
  workbook.created = new Date()

  const sheet = workbook.addWorksheet(`${dayName} ${text.sheet}`, {
    // Başlık + kulüp/öğretmen/derslik (+ saat) satırları kaydırırken sabit kalır
    views: [{ state: "frozen", ySplit: showTimeRow ? 5 : 4, showGridLines: false }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  })

  const colCount = Math.max(columns.length, 1)
  for (let c = 1; c <= colCount; c++) sheet.getColumn(c).width = 26

  sheet.mergeCells(1, 1, 1, colCount)
  headerCell(
    sheet.getCell(1, 1),
    `${upperTr(dayName)} ${text.label} PROGRAMI${sharedTime ? ` (${sharedTime})` : ""}`,
    22
  )
  sheet.getRow(1).height = 40

  if (columns.length === 0) {
    headerCell(sheet.getCell(2, 1), `Bu gün için ${text.empty} programı yok`, 12)
    sheet.getRow(2).height = 30
  } else {
    const headerRows: Array<{ pick: (c: BoardColumn) => string; size: number; height: number }> = [
      { pick: (c) => c.title, size: 12, height: 36 },
      { pick: (c) => c.teacher, size: 12, height: 22 },
      { pick: (c) => c.room, size: 12, height: 36 },
      ...(showTimeRow ? [{ pick: (c: BoardColumn) => c.time, size: 11, height: 20 }] : []),
    ]
    headerRows.forEach((hr, i) => {
      const row = sheet.getRow(2 + i)
      row.height = hr.height
      columns.forEach((col, c) => headerCell(row.getCell(c + 1), hr.pick(col), hr.size))
    })

    const firstStudentRow = 2 + headerRows.length
    const maxStudents = Math.max(...columns.map((c) => c.students.length), 0)
    for (let i = 0; i < maxStudents; i++) {
      const row = sheet.getRow(firstStudentRow + i)
      row.height = 18
      columns.forEach((col, c) => {
        const cell = row.getCell(c + 1)
        cell.value = col.students[i] ?? ""
        cell.font = { size: 11, name: "Calibri" }
        cell.alignment = { vertical: "middle", horizontal: "left" }
        cell.border = border
      })
    }
  }

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
  return { buffer, dayName, columnCount: columns.length }
}
