/**
 * seed.ts'in oluşturduğu demo kayıtları siler (yalnızca manifest.json'daki kimlikler).
 * Çalıştırma (web/ içinde): npx tsx scripts/demo-student/cleanup.ts
 */
import { PrismaClient } from "@prisma/client"
import { readFileSync, renameSync } from "fs"
import path from "path"

const prisma = new PrismaClient()
const MANIFEST = path.join(__dirname, "manifest.json")

async function main() {
  const m = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
    studentId: string
    homeworkIds: string[]
    attendanceIds: string[]
    commentIds: string[]
    activityEventIds: string[]
    examIds: string[]
  }
  // Ödev atamaları, faaliyet katılımcıları ve sınavın bölüm/soru/kazanım/sonuçları cascade ile silinir.
  const hw = await prisma.homework.deleteMany({ where: { id: { in: m.homeworkIds }, title: { startsWith: "[DEMO]" } } })
  const att = await prisma.attendance.deleteMany({ where: { id: { in: m.attendanceIds }, studentId: m.studentId } })
  const com = await prisma.studentComment.deleteMany({ where: { id: { in: m.commentIds }, studentId: m.studentId } })
  const act = await prisma.activityEvent.deleteMany({ where: { id: { in: m.activityEventIds }, title: { startsWith: "[DEMO]" } } })
  // Etüt geçmişi önizleme kayıtları (sourceId "demo-" ile başlar)
  const etut = await prisma.etutHistory.deleteMany({ where: { studentId: m.studentId, sourceId: { startsWith: "demo-" } } })
  // exams.scanLayoutSnapshot canlıda olmayabilir; ham SQL ile sil
  let ex = 0
  for (const id of m.examIds) {
    ex += await prisma.$executeRaw`DELETE FROM "exams" WHERE "id" = ${id} AND "name" LIKE '[DEMO]%'`
  }
  console.log({ homeworks: hw.count, attendances: att.count, comments: com.count, activityEvents: act.count, etutHistory: etut.count, exams: ex })
  renameSync(MANIFEST, MANIFEST.replace(/\.json$/, `.removed-${Date.now()}.json`))
}

main().finally(() => prisma.$disconnect())
