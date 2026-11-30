/**
 * Mağaza incelemesi için demo veritabanını kurar: şema + tamamen kurgusal veri.
 *
 *   DEMO_DATABASE_URL="postgresql://..." DEMO_PASSWORD="..." node scripts/setup-demo-db.cjs
 *
 * Yalnızca BOŞ bir veritabanında çalışır; canlı veritabanına (DATABASE_URL / DIRECT_URL) bağlanmaz.
 * Giriş TC'leri 0 ile başlar, gerçek TC kimlik numarası 0 ile başlayamaz:
 *   öğretmen 00000000001, veli (öğrenci TC) 00000000002
 */
const { execFileSync } = require("node:child_process")
const { mkdtempSync, readFileSync, writeFileSync } = require("node:fs")
const { tmpdir } = require("node:os")
const path = require("node:path")
const bcrypt = require("bcrypt")
const { PrismaClient } = require("@prisma/client")

const url = process.env.DEMO_DATABASE_URL
const password = process.env.DEMO_PASSWORD
if (!url || !password || password.length < 8) {
  throw new Error("DEMO_DATABASE_URL ve en az 8 karakterlik DEMO_PASSWORD gerekli.")
}

/** Neon'un havuzlu ve doğrudan adresleri aynı veritabanıdır. */
const identity = (value) => {
  const u = new URL(value)
  return `${u.hostname.replace("-pooler.", ".")}${u.pathname}`
}
const envFile = path.join(__dirname, "../.env")
let envText = ""
try {
  envText = readFileSync(envFile, "utf8")
} catch {}
const liveUrls = [process.env.DATABASE_URL, process.env.DIRECT_URL, ...(envText.match(/postgres(?:ql)?:\/\/[^\s"']+/g) ?? [])]
if (liveUrls.filter(Boolean).some((live) => identity(live) === identity(url))) {
  throw new Error("DEMO_DATABASE_URL canlı veritabanını gösteriyor. İşlem durduruldu.")
}

const prisma = new PrismaClient({ datasourceUrl: url })
const days = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000)

async function main() {
  const [{ count }] = await prisma.$queryRaw`
    SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'`
  if (count > 0) throw new Error("Veritabanı boş değil. İşlem durduruldu.")

  const root = path.join(__dirname, "..")
  const schema = path.join(root, "prisma/schema.prisma")
  const sql = execFileSync("npx", ["prisma", "migrate", "diff", "--from-empty", "--to-schema-datamodel", schema, "--script"], {
    cwd: root,
    encoding: "utf8",
  })
  const file = path.join(mkdtempSync(path.join(tmpdir(), "demo-")), "schema.sql")
  writeFileSync(file, sql)
  await prisma.$disconnect()
  execFileSync("npx", ["prisma", "db", "execute", "--url", url, "--file", file], { cwd: root, stdio: "inherit" })

  const hashed = await bcrypt.hash(password, 10)
  const account = { password: hashed, isFirstLogin: false, mustChangePassword: false }
  const now = new Date()
  const startYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1

  const year = await prisma.academicYear.create({
    data: {
      name: `${startYear}-${startYear + 1}`,
      startDate: new Date(Date.UTC(startYear, 8, 1)),
      endDate: new Date(Date.UTC(startYear + 1, 7, 31)),
      isActive: true,
      weekendDays: ["SATURDAY", "SUNDAY"],
    },
  })
  const teacher = await prisma.staff.create({
    data: { firstName: "Demo", lastName: "Öğretmen", tcNumber: "00000000001", department: "OGRETMEN", subject: "Matematik", ...account },
  })
  const klass = await prisma.class.create({
    data: { name: "5/A", grade: 5, section: "A", academicYearId: year.id },
  })
  const subject = await prisma.subject.create({
    data: { academicYearId: year.id, name: "Matematik", grade: 5, section: "A", classId: klass.id },
  })
  await prisma.subjectAssignment.create({ data: { subjectId: subject.id, staffId: teacher.id } })

  const students = []
  for (const [i, firstName] of ["Ada", "Bora", "Ceren", "Deniz", "Ece", "Kaan"].entries()) {
    const student = await prisma.student.create({
      data: {
        firstName,
        lastName: "Örnek",
        tcNumber: String(i + 2).padStart(11, "0"),
        birthDate: new Date("2016-01-01T00:00:00Z"),
        grade: "5. Sınıf",
        address: "Örnek adres",
        motherName: `Anne Örnek ${i + 1}`, motherTc: "0", motherPhone: "", motherAddress: "", motherOccupation: "",
        fatherName: `Baba Örnek ${i + 1}`, fatherTc: "0", fatherPhone: "", fatherAddress: "", fatherOccupation: "",
        classAssignments: { create: { classId: klass.id } },
      },
    })
    students.push(student)
  }
  await prisma.parent.create({
    data: {
      studentTcNumber: students[0].tcNumber,
      ...account,
      students: {
        create: { studentId: students[0].id, relation: "ANNE", parentName: "Anne Örnek 1", parentTcNumber: "0" },
      },
    },
  })

  for (let dayOfWeek = 1; dayOfWeek <= 5; dayOfWeek++) {
    for (const [startTime, endTime] of [["09:00", "09:40"], ["10:00", "10:40"]]) {
      await prisma.schedule.create({
        data: { classId: klass.id, subjectId: subject.id, subjectName: "Matematik", teacherId: teacher.id, dayOfWeek, startTime, endTime, room: "5/A" },
      })
    }
  }
  for (const [title, due, done] of [["Kesirler alıştırması", 5, false], ["Doğal sayılar testi", -3, true]]) {
    await prisma.homework.create({
      data: {
        title, description: "Demo ödev açıklaması.", dueDate: days(due), subject: "Matematik",
        teacherId: teacher.id, classId: klass.id,
        assignments: { create: students.map((s) => ({ studentId: s.id, isCompleted: done, completedAt: done ? now : null })) },
      },
    })
  }
  for (const [i, s] of students.entries()) {
    await prisma.attendance.create({
      data: {
        classId: klass.id, teacherId: teacher.id, date: days(-1), lessonName: "Matematik",
        startTime: "09:00", endTime: "09:40", studentId: s.id, status: i === 3 ? "LATE" : "PRESENT",
      },
    })
  }
  const club = await prisma.club.create({
    data: { name: "Satranç Kulübü", capacity: 20, gradeLevels: [5], instructorId: teacher.id },
  })
  await prisma.clubSelection.createMany({ data: students.slice(0, 3).map((s) => ({ studentId: s.id, clubId: club.id })) })
  console.log("Demo veritabanı hazır. Öğretmen: 00000000001, veli: 00000000002")
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
