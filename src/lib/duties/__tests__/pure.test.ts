import assert from "node:assert/strict"
import { buildCalendar } from "@/lib/neredeyiz/calendar"
import { coverageStatus, expectedLessons, isoWeekKey, isoWeekday, lessonDue, termProgressPct, type LessonSlot } from "../pure"
import { mergeDutyRules, DEFAULT_DUTY_RULES } from "../rules"

const cal = buildCalendar({
  academicYearId: "y",
  startDate: new Date("2026-09-07T00:00:00Z"),
  endDate: new Date("2027-06-25T00:00:00Z"),
  holidays: [{ startDate: new Date("2026-10-29T00:00:00Z"), endDate: new Date("2026-10-29T00:00:00Z"), blocksTeaching: true }],
  disruptions: [
    {
      startDate: new Date("2026-11-04T00:00:00Z"),
      endDate: new Date("2026-11-04T00:00:00Z"),
      scope: "CLASSES",
      affectedSubjects: [],
      affectedClassIds: ["c1"],
      affectedStaffIds: [],
    },
  ],
})

const slot = (dayOfWeek: number, extra: Partial<LessonSlot> = {}): LessonSlot => ({
  scheduleId: `s${dayOfWeek}`,
  classId: "c1",
  className: "5/A",
  subjectName: "Matematik",
  subjectId: null,
  dayOfWeek,
  startTime: "09:00",
  endTime: "09:40",
  saturdayEnabled: false,
  ...extra,
})

assert.equal(isoWeekday("2026-10-26"), 1) // Pazartesi
assert.equal(isoWeekday("2026-11-01"), 7) // Pazar

// 26 Ekim–1 Kasım haftası: Pzt ve Per (29 Ekim tatil) dersleri → yalnızca Pazartesi beklenir
let got = expectedLessons(cal, [slot(1), slot(4)], "2026-10-26", "2026-11-01", "t1", new Set())
assert.deepEqual(got.map((l) => l.day), ["2026-10-26"])

// Sınıfa özel aksama (4 Kasım Çarşamba) → beklenmez; başka sınıf etkilenmez
got = expectedLessons(cal, [slot(3), slot(3, { scheduleId: "x", classId: "c2" })], "2026-11-04", "2026-11-04", "t1", new Set())
assert.deepEqual(got.map((l) => l.classId), ["c2"])

// İzinli gün beklenmez
got = expectedLessons(cal, [slot(1)], "2026-10-26", "2026-10-26", "t1", new Set(["2026-10-26"]))
assert.equal(got.length, 0)

// Cumartesi: yalnızca cumartesi açık sınıflarda
got = expectedLessons(cal, [slot(6), slot(6, { scheduleId: "sat", saturdayEnabled: true })], "2026-10-31", "2026-10-31", "t1", new Set())
assert.deepEqual(got.map((l) => l.scheduleId), ["sat"])

// Yıl dışı beklenmez
assert.equal(expectedLessons(cal, [slot(1)], "2026-08-31", "2026-08-31", "t1", new Set()).length, 0)

// Hatırlatma zamanı: 09:40 + 2 saat
assert.equal(lessonDue({ day: "2026-10-26", endTime: "09:40" }, "2026-10-26", "11:39", 2), false)
assert.equal(lessonDue({ day: "2026-10-26", endTime: "09:40" }, "2026-10-26", "11:40", 2), true)
assert.equal(lessonDue({ day: "2026-10-26", endTime: "15:00" }, "2026-10-27", "08:00", 2), true)

// Dönem ilerlemesi ve kapsama
assert.equal(termProgressPct("2026-09-01", "2026-09-11", "2026-09-06"), 50)
assert.equal(coverageStatus(0, 0, 90, 50, 80), "none")
assert.equal(coverageStatus(10, 10, 90, 50, 80), "ok")
assert.equal(coverageStatus(2, 10, 30, 50, 80), "soon") // dönem başı, geride
assert.equal(coverageStatus(6, 10, 55, 50, 80), "ok") // ilerlemeye ayak uyduruyor
assert.equal(coverageStatus(3, 10, 55, 50, 80), "late")
assert.equal(coverageStatus(5, 10, 85, 50, 80), "critical")

// ISO hafta
assert.equal(isoWeekKey("2026-12-31"), "2026-W53")
assert.equal(isoWeekKey("2027-01-04"), "2027-W01")

// Ayar birleştirme: eksikler varsayılandan, geçersiz sayı yok sayılır
const merged = mergeDutyRules({ homework: { enabled: false, params: { intervalDays: 10, markWithinDays: "x" } } })
assert.equal(merged.homework.enabled, false)
assert.equal(merged.homework.params.intervalDays, 10)
assert.equal(merged.homework.params.markWithinDays, DEFAULT_DUTY_RULES.homework.params.markWithinDays)
assert.equal(merged.attendance.enabled, true)

console.log("duties pure: ok")
