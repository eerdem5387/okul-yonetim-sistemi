/**
 * Etüt geçmişi başlamadan (14 Aralık 2026) önceki ÖÇG ve kulüp yoklamalarını etut_history'e aktarır.
 * Yoklamada konu ve derslik tutulmadığı için bu kayıtlar konusuz/dersliksizdir.
 * Tekrar çalıştırmak güvenlidir (tekil anahtar → çift kayıt olmaz).
 *
 *   npx tsx scripts/backfill-etut-history-from-attendance.ts          # kuru çalıştırma
 *   npx tsx scripts/backfill-etut-history-from-attendance.ts --apply  # yaz
 */
import { existsSync, readFileSync } from "node:fs"
import { PrismaClient } from "@prisma/client"
import { isoDateTR } from "@/lib/dates"

const CUTOFF = "2026-12-14" // bu günden itibaren canlı senkron yazıyor
const db = new PrismaClient()
const hhmm = (t: string) => {
  const m = String(t ?? "").match(/^(\d{1,2}):(\d{2})/)
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : t
}
const dow = (iso: string) => {
  const d = new Date(`${iso}T12:00:00+03:00`).getUTCDay()
  return d === 0 ? 7 : d
}

async function main() {
  const apply = process.argv.includes("--apply")
  // Demo öğrencinin sahte yoklamaları aktarılmaz
  const manifest = "scripts/demo-student/manifest.json"
  const demoIds: string[] = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")).attendanceIds ?? [] : []
  const rows = await db.attendance.findMany({
    where: { id: { notIn: demoIds }, kind: { in: ["STUDY_GROUP", "CLUB"] }, date: { lt: new Date(`${CUTOFF}T00:00:00+03:00`) } },
    select: {
      kind: true,
      date: true,
      startTime: true,
      endTime: true,
      lessonName: true,
      studentId: true,
      teacherId: true,
      studyGroupSessionId: true,
      clubScheduleId: true,
      teacher: { select: { firstName: true, lastName: true } },
      studyGroupSession: { select: { studyGroup: { select: { name: true } } } },
      clubSchedule: { select: { club: { select: { name: true } }, clubGroup: { select: { name: true } } } },
    },
  })

  const data = rows.map((a) => {
    const iso = isoDateTR(a.date)
    const isStudy = a.kind === "STUDY_GROUP"
    const clubName = a.clubSchedule?.club.name
    const groupName = a.clubSchedule?.clubGroup?.name
    return {
      studentId: a.studentId,
      date: new Date(`${iso}T00:00:00Z`),
      dayOfWeek: dow(iso),
      startTime: hhmm(a.startTime),
      endTime: hhmm(a.endTime),
      kind: isStudy ? ("STUDY_GROUP" as const) : ("CLUB" as const),
      sourceId: (isStudy ? a.studyGroupSessionId : a.clubScheduleId) ?? `attendance:${a.lessonName}:${hhmm(a.startTime)}`,
      title: (isStudy ? a.studyGroupSession?.studyGroup.name : clubName) ?? a.lessonName,
      subtitle: !isStudy && groupName && groupName !== clubName ? groupName : null,
      topic: null,
      teacherId: a.teacherId,
      teacherName: a.teacher ? `${a.teacher.firstName} ${a.teacher.lastName}` : null,
      room: null,
    }
  })

  const days = new Set(data.map((d) => d.date.toISOString().slice(0, 10)))
  const byKind = data.reduce<Record<string, number>>((m, d) => ((m[d.kind] = (m[d.kind] ?? 0) + 1), m), {})
  console.log({ attendances: rows.length, days: [...days].sort(), byKind })
  if (!apply) {
    console.log("Kuru çalıştırma; yazmak için --apply")
    return
  }
  let written = 0
  for (let i = 0; i < data.length; i += 1000) {
    written += (await db.etutHistory.createMany({ data: data.slice(i, i + 1000), skipDuplicates: true })).count
  }
  console.log({ written })
}

main().finally(() => db.$disconnect())
