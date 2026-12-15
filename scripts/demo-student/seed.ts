/**
 * Öğrenci Panosu'nu denemek için TC 12312312312 "Deneme Öğrenci" adına demo veri oluşturur.
 * Oluşturulan her kaydın kimliği manifest.json'a yazılır; `cleanup.ts` yalnızca bunları siler.
 *
 * Çalıştırma (web/ içinde):  npx tsx scripts/demo-student/seed.ts
 * Geri alma:                 npx tsx scripts/demo-student/cleanup.ts
 *
 * Ortak listelerde görünen kayıtların (sınav, ödev, faaliyet) adı "[DEMO]" ile başlar ve hepsi
 * "Sistem Yöneticisi" personeline bağlanır; gerçek öğretmenlerin listeleri etkilenmez.
 */
import { PrismaClient, type AttendanceKind, type AttendanceStatus, type CommentType } from "@prisma/client"
import { randomUUID } from "crypto"
import { existsSync, writeFileSync } from "fs"
import path from "path"

const prisma = new PrismaClient()
const TC = "12312312312"
const MANIFEST = path.join(__dirname, "manifest.json")

// Tekrarlanabilir "rastgele" (her çalıştırmada aynı veri)
let seed = 42
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32
  return seed / 2 ** 32
}
const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)]!

const DAY = 24 * 60 * 60 * 1000
const today = new Date()
today.setHours(0, 0, 0, 0)
const daysAgo = (n: number, hour = 9) => {
  const d = new Date(today.getTime() - n * DAY)
  d.setHours(hour, 0, 0, 0)
  return d
}
const isWeekday = (d: Date) => d.getDay() !== 0 && d.getDay() !== 6

type Manifest = {
  studentId: string
  createdAt: string
  homeworkIds: string[]
  attendanceIds: string[]
  commentIds: string[]
  activityEventIds: string[]
  examIds: string[]
}

async function main() {
  if (existsSync(MANIFEST)) {
    throw new Error("manifest.json zaten var: demo veri daha önce oluşturulmuş. Önce cleanup.ts çalıştırın.")
  }
  const student = await prisma.student.findFirst({ where: { tcNumber: TC }, select: { id: true, firstName: true, lastName: true } })
  if (!student) throw new Error(`TC ${TC} ile öğrenci bulunamadı`)
  const staff = await prisma.staff.findFirst({ where: { department: "SUPER_ADMIN" }, select: { id: true } })
  if (!staff) throw new Error("Sistem Yöneticisi personeli bulunamadı")
  const year = await prisma.academicYear.findFirst({ where: { isActive: true, parentActiveYearId: null }, select: { id: true } })

  const m: Manifest = {
    studentId: student.id,
    createdAt: new Date().toISOString(),
    homeworkIds: [],
    attendanceIds: [],
    commentIds: [],
    activityEventIds: [],
    examIds: [],
  }
  const save = () => writeFileSync(MANIFEST, JSON.stringify(m, null, 2))
  save()

  try {
    // ---------------- Ödevler ----------------
    const homeworks: Array<[string, string, number, number, boolean, string?]> = [
      // [ders, başlık, kaç gün önce verildi, teslime kaç gün (verilişten), tamamlandı mı, not]
      ["Matematik", "Fonksiyonlar test föyü (40 soru)", 40, 7, true, "Tamamı çözülmüş, çok düzenli."],
      ["Türk Dili ve Edebiyatı", "Divan edebiyatı nazım biçimleri özeti", 33, 7, true],
      ["Fizik", "Newton'un hareket yasaları problem seti", 26, 5, true, "İki soruda birim hatası var."],
      ["Kimya", "Mol kavramı çalışma kâğıdı", 20, 6, false],
      ["İngilizce", "Unit 4 reading & vocabulary", 15, 4, true],
      ["Biyoloji", "Hücre bölünmeleri kavram haritası", 11, 7, true],
      ["Tarih", "Osmanlı kuruluş dönemi kronoloji çalışması", 6, 7, false],
      ["Matematik", "Polinomlar: kazanım tarama testi", 3, 5, false],
      ["Coğrafya", "Türkiye iklim tipleri haritası", 1, 6, false],
    ]
    for (const [subject, title, ago, due, done, note] of homeworks) {
      const createdAt = daysAgo(ago, 14)
      const hw = await prisma.homework.create({
        data: {
          title: `[DEMO] ${title}`,
          description: `${subject} dersi için demo ödev. Öğrenci Panosu denemesi amacıyla oluşturuldu.`,
          dueDate: new Date(createdAt.getTime() + due * DAY),
          subject,
          teacherId: staff.id,
          createdAt,
          assignments: {
            create: {
              studentId: student.id,
              isCompleted: done,
              completedAt: done ? new Date(createdAt.getTime() + (due - 1) * DAY) : null,
              completedBy: done ? staff.id : null,
              note: note ?? null,
              createdAt,
            },
          },
        },
        select: { id: true },
      })
      m.homeworkIds.push(hw.id)
    }
    save()
    console.log(`Ödev: ${m.homeworkIds.length}`)

    // ---------------- Yoklama ----------------
    // Ders saatleri (CLASS): her hafta içi günü 4 ders
    const timetable: Record<number, string[]> = {
      1: ["Matematik", "Fizik", "Türk Dili ve Edebiyatı", "İngilizce"],
      2: ["Kimya", "Matematik", "Tarih", "Biyoloji"],
      3: ["Türk Dili ve Edebiyatı", "Coğrafya", "Matematik", "Beden Eğitimi"],
      4: ["Fizik", "İngilizce", "Kimya", "Din Kültürü"],
      5: ["Biyoloji", "Matematik", "Tarih", "Görsel Sanatlar"],
    }
    const slots = [
      ["08:40", "09:20"],
      ["09:30", "10:10"],
      ["10:20", "11:00"],
      ["11:10", "11:50"],
    ]
    const classStatus = (): AttendanceStatus => {
      const r = rnd()
      return r < 0.9 ? "PRESENT" : r < 0.94 ? "LATE" : r < 0.97 ? "EXCUSED" : "ABSENT"
    }
    const rows: Array<{
      kind: AttendanceKind
      date: Date
      lessonName: string
      startTime: string
      endTime: string
      status: AttendanceStatus
      note: string | null
    }> = []
    for (let ago = 45; ago >= 0; ago--) {
      const date = daysAgo(ago, 0)
      if (!isWeekday(date)) continue
      // Bir gün tamamen raporlu
      const sickDay = ago === 17
      timetable[date.getDay()]!.forEach((lesson, i) => {
        const status: AttendanceStatus = sickDay ? "EXCUSED" : classStatus()
        rows.push({
          kind: "CLASS",
          date,
          lessonName: lesson,
          startTime: slots[i]![0]!,
          endTime: slots[i]![1]!,
          status,
          note: sickDay ? "Doktor raporu" : status === "LATE" ? "10 dk geç geldi" : null,
        })
      })
      // Etüt (ÖÇG): salı ve perşembe
      if (date.getDay() === 2 || date.getDay() === 4) {
        const r = rnd()
        rows.push({
          kind: "STUDY_GROUP",
          date,
          lessonName: date.getDay() === 2 ? "TYT Matematik Etüdü" : "Fizik Soru Çözümü",
          startTime: "15:30",
          endTime: "16:30",
          status: sickDay ? "EXCUSED" : r < 0.8 ? "PRESENT" : r < 0.9 ? "LATE" : "ABSENT",
          note: null,
        })
      }
      // Kulüp: çarşamba
      if (date.getDay() === 3) {
        rows.push({
          kind: "CLUB",
          date,
          lessonName: "Robotik Kulübü",
          startTime: "14:50",
          endTime: "16:20",
          status: rnd() < 0.85 ? "PRESENT" : "EXCUSED",
          note: null,
        })
      }
    }
    for (const r of rows) {
      const a = await prisma.attendance.create({
        data: { ...r, teacherId: staff.id, studentId: student.id, createdAt: new Date(r.date.getTime() + 10 * 60 * 60 * 1000) },
        select: { id: true },
      })
      m.attendanceIds.push(a.id)
    }
    save()
    console.log(`Yoklama: ${m.attendanceIds.length}`)

    // ---------------- Görüşler ----------------
    const comments: Array<[CommentType, string, boolean, number, string]> = [
      ["ACADEMIC", "Matematik", true, 2, "Polinomlar konusunda derse aktif katılıyor, tahtada çözdüğü sorular sınıfa örnek oldu."],
      ["BEHAVIORAL", "Sosyal Gelişim", true, 6, "Grup çalışmalarında arkadaşlarına yardımcı oluyor, liderlik özellikleri öne çıkıyor."],
      ["ACADEMIC", "Fizik", false, 9, "Son iki hafta ödevlerini eksik getirdi; problem çözümlerinde birim dönüşümlerine dikkat etmeli."],
      ["GENERAL", "Rehberlik", true, 14, "Hedef üniversite görüşmesi yapıldı. Haftalık çalışma planı birlikte hazırlandı."],
      ["BEHAVIORAL", "Sınıf İçi Davranış", false, 21, "Ders sırasında telefonla ilgilendiği için uyarıldı; sonrasında tutumu olumlu."],
      ["ACADEMIC", "Türk Dili ve Edebiyatı", true, 28, "Kompozisyon ödevi özgün ve akıcıydı; okuma alışkanlığı belirgin."],
      ["ACADEMIC", "Kimya", true, 52, "Laboratuvar çalışmalarında dikkatli ve meraklı."],
    ]
    for (const [commentType, category, isPositive, ago, content] of comments) {
      const c = await prisma.studentComment.create({
        data: { studentId: student.id, staffId: staff.id, commentType, category, isPositive, content, createdAt: daysAgo(ago, 13) },
        select: { id: true },
      })
      m.commentIds.push(c.id)
    }
    save()
    console.log(`Görüş: ${m.commentIds.length}`)

    // ---------------- Faaliyetler ----------------
    const activities = [
      { mainType: "EGITIM", subtype: "robotik", certificateType: "ROBOTIK_SERTIFIKA", title: "Robotik Kodlama Atölyesi", ago: 70, days: 30, location: "Robotik Laboratuvarı", status: "ONAYLANDI", score: 92 },
      { mainType: "GEZI", subtype: "genel", certificateType: "GEZI_KATILIM", title: "Ankara Anıtkabir ve MTA Müzesi Gezisi", ago: 48, days: 1, location: "Ankara", status: "ONAYLANDI", score: null },
      { mainType: "TURNUVA", subtype: "yarismalar", certificateType: "TURNUVA_KATILIM", title: "Okullar Arası Matematik Yarışması", ago: 25, days: 1, location: "Konferans Salonu", status: "ONAY_BEKLIYOR", score: null, placement: "İlçe 3.lüğü" },
      { mainType: "SPOR", subtype: "voleybol", certificateType: "VOLEYBOL_EGITIM", title: "Voleybol Okul Takımı Antrenmanları", ago: 60, days: 55, location: "Spor Salonu", status: "IMZA_SURECINDE", score: 80 },
    ] as const
    for (const a of activities) {
      const startDate = daysAgo(a.ago, 9)
      const ev = await prisma.activityEvent.create({
        data: {
          mainType: a.mainType,
          subtype: a.subtype,
          certificateType: a.certificateType,
          title: `[DEMO] ${a.title}`,
          description: "Öğrenci Panosu denemesi için oluşturulan demo faaliyet.",
          startDate,
          endDate: new Date(startDate.getTime() + a.days * DAY),
          location: a.location,
          organizerName: "Sistem Yöneticisi",
          durationDays: a.days,
          academicYearId: year?.id ?? null,
          teacherId: staff.id,
          createdBy: staff.id,
          participants: {
            create: {
              studentId: student.id,
              score: a.score,
              tournamentPlacement: "placement" in a ? a.placement : null,
              verificationStatus: a.status,
              isVerified: a.status === "ONAYLANDI",
              verifiedBy: a.status === "ONAYLANDI" ? staff.id : null,
              verifiedAt: a.status === "ONAYLANDI" ? new Date(startDate.getTime() + (a.days + 2) * DAY) : null,
            },
          },
        },
        select: { id: true },
      })
      m.activityEventIds.push(ev.id)
    }
    save()
    console.log(`Faaliyet: ${m.activityEventIds.length}`)

    // ---------------- Sınavlar (yayınlanmış) ----------------
    // Canlı DB'de exams.scanLayoutSnapshot sütunu henüz yok; Prisma create tüm sütunları döndürmeye çalıştığından
    // sınav satırı ham SQL ile eklenir. Diğer tablolar normal.
    const sections = [
      { name: "Türkçe", count: 20, outcomes: [["Paragraf", "Paragrafta ana düşünceyi belirler."], ["Dil Bilgisi", "Cümlenin ögelerini ayırt eder."], ["Sözcükte Anlam", "Sözcüğün bağlam içindeki anlamını belirler."]] },
      { name: "Sosyal Bilimler", count: 10, outcomes: [["Tarih", "Osmanlı kuruluş dönemi gelişmelerini açıklar."], ["Coğrafya", "Türkiye'nin iklim özelliklerini yorumlar."]] },
      { name: "Matematik", count: 20, outcomes: [["Fonksiyonlar", "Fonksiyonlarda bileşke ve ters fonksiyonu kullanır."], ["Polinomlar", "Polinomlarda bölme işlemi yapar."], ["Problemler", "Oran-orantı problemlerini çözer."]] },
      { name: "Fen Bilimleri", count: 10, outcomes: [["Fizik", "Newton'un hareket yasalarını uygular."], ["Kimya", "Mol kavramını hesaplamalarda kullanır."], ["Biyoloji", "Hücre bölünmelerini karşılaştırır."]] },
    ]
    // Her sınavda öğrencinin ders bazında doğru oranı (gelişim eğilimi; Fen zayıf kalır)
    const exams = [
      { name: "TYT Deneme 1", ago: 63, type: "DENEME", rate: { Türkçe: 0.6, "Sosyal Bilimler": 0.5, Matematik: 0.45, "Fen Bilimleri": 0.3 } },
      { name: "TYT Deneme 2", ago: 42, type: "DENEME", rate: { Türkçe: 0.65, "Sosyal Bilimler": 0.6, Matematik: 0.5, "Fen Bilimleri": 0.35 } },
      { name: "TYT Deneme 3", ago: 21, type: "YKS", rate: { Türkçe: 0.7, "Sosyal Bilimler": 0.55, Matematik: 0.6, "Fen Bilimleri": 0.4 } },
      { name: "TYT Deneme 4", ago: 5, type: "YKS", rate: { Türkçe: 0.75, "Sosyal Bilimler": 0.65, Matematik: 0.65, "Fen Bilimleri": 0.4 } },
    ] as const
    const letters = ["A", "B", "C", "D", "E"]
    const rule = "4 yanlış 1 doğruyu götürür; çift işaret yanlış sayılır"

    for (const ex of exams) {
      const examId = `demo_${randomUUID().replace(/-/g, "").slice(0, 20)}`
      const examDate = daysAgo(ex.ago, 10)
      await prisma.$executeRaw`
        INSERT INTO "exams" ("id","name","examType","examDate","grade","description","status","definitionVersion","publishedAt","lockedAt","createdById","isActive","createdAt","updatedAt")
        VALUES (${examId}, ${`[DEMO] ${ex.name}`}, ${ex.type}::"ExamType", ${examDate}, 10,
                ${"Öğrenci Panosu denemesi için demo sınav; yalnızca Deneme Öğrenci'nin sonucu var."},
                'PUBLISHED'::"ExamStatus", 1, ${new Date(examDate.getTime() + 3 * DAY)}, ${examDate}, ${staff.id}, true, ${examDate}, ${examDate})`
      m.examIds.push(examId)
      save()

      let qNo = 1
      const sectionScores: Array<{ name: string; correct: number; wrong: number; blank: number; net: number }> = []
      const answerRows: Array<{ questionId: string; questionNo: number; givenAnswer: string | null; isCorrect: boolean | null; isBlank: boolean }> = []
      for (let si = 0; si < sections.length; si++) {
        const sec = sections[si]!
        const start = qNo
        const section = await prisma.examSection.create({
          data: { examId, name: sec.name, questionStart: start, questionEnd: start + sec.count - 1, sortOrder: si },
          select: { id: true },
        })
        const outcomeIds: string[] = []
        for (let oi = 0; oi < sec.outcomes.length; oi++) {
          const [topic, lo] = sec.outcomes[oi]!
          const o = await prisma.examOutcome.create({
            data: { examId, code: `${sec.name.slice(0, 3).toUpperCase()}.${oi + 1}`, subject: sec.name, topic, learningOutcome: lo, sortOrder: si * 10 + oi },
            select: { id: true },
          })
          outcomeIds.push(o.id)
        }
        let correct = 0
        let wrong = 0
        let blank = 0
        const rate = ex.rate[sec.name as keyof typeof ex.rate]
        for (let i = 0; i < sec.count; i++, qNo++) {
          const key = pick(letters)
          // Bazı kazanımlar diğerlerinden zayıf olsun
          const outcomeIdx = i % outcomeIds.length
          const bias = outcomeIdx === outcomeIds.length - 1 ? -0.15 : 0.05
          const q = await prisma.examQuestion.create({
            data: { examId, sectionId: section.id, questionNo: qNo, correctAnswer: key, outcomeId: outcomeIds[outcomeIdx], sortOrder: qNo },
            select: { id: true },
          })
          const r = rnd()
          if (r < rate + bias) {
            correct++
            answerRows.push({ questionId: q.id, questionNo: qNo, givenAnswer: key, isCorrect: true, isBlank: false })
          } else if (r < rate + bias + (1 - rate) * 0.55) {
            wrong++
            answerRows.push({ questionId: q.id, questionNo: qNo, givenAnswer: pick(letters.filter((l) => l !== key)), isCorrect: false, isBlank: false })
          } else {
            blank++
            answerRows.push({ questionId: q.id, questionNo: qNo, givenAnswer: null, isCorrect: null, isBlank: true })
          }
        }
        sectionScores.push({ name: sec.name, correct, wrong, blank, net: Math.round((correct - wrong / 4) * 100) / 100 })
      }
      const correct = sectionScores.reduce((n, s) => n + s.correct, 0)
      const wrong = sectionScores.reduce((n, s) => n + s.wrong, 0)
      const blank = sectionScores.reduce((n, s) => n + s.blank, 0)
      const net = Math.round((correct - wrong / 4) * 100) / 100
      await prisma.examResult.create({
        data: {
          examId,
          studentId: student.id,
          scores: { summary: { correct, wrong, blank, ambiguous: 0, net }, sections: sectionScores, rule },
          totalScore: net,
          netScore: net,
          correctCount: correct,
          wrongCount: wrong,
          blankCount: blank,
          ranking: 1,
          percentile: 100,
          bookletVariant: "A",
          enteredById: staff.id,
          createdAt: new Date(examDate.getTime() + 3 * DAY),
          answers: { create: answerRows },
        },
        select: { id: true },
      })
      console.log(`Sınav: [DEMO] ${ex.name} → net ${net}`)
    }
    save()
  } catch (e) {
    save()
    console.error("Hata oluştu; o ana kadar oluşturulanlar manifest.json'da. Geri almak için cleanup.ts çalıştırın.")
    throw e
  }
  console.log(`Tamam. Manifest: ${MANIFEST}`)
}

main().finally(() => prisma.$disconnect())
