import assert from "node:assert/strict"
import { canChangeStatus, canEditAppointment, isPastDay, parseAppointmentTime, timeTR, validateAppointment, weekRange } from "../rules"
import { matchStudents } from "../../students/match"

assert.equal(parseAppointmentTime("2027-01-12", "14:30")?.toISOString(), "2027-01-12T11:30:00.000Z")
assert.equal(parseAppointmentTime("2027-01-12", "00:15")?.toISOString(), "2027-01-11T21:15:00.000Z")
assert.equal(parseAppointmentTime("2027-02-31", "10:00"), null)
assert.equal(parseAppointmentTime("2027-01-12", "25:00"), null)
assert.equal(timeTR("2027-01-11T21:15:00.000Z"), "00:15")

assert.equal(isPastDay(new Date("2027-01-11T20:59:00Z"), new Date("2027-01-11T21:01:00Z")), true)
assert.equal(isPastDay(new Date("2027-01-12T05:00:00Z"), new Date("2027-01-12T15:00:00Z")), false)

assert.deepEqual(weekRange("2027-01-17"), { from: "2027-01-11", to: "2027-01-17" }) // Pazar
assert.deepEqual(weekRange("2027-01-11"), { from: "2027-01-11", to: "2027-01-17" })

assert.equal(canChangeStatus("PLANLANDI", "GELDI"), true)
assert.equal(canChangeStatus("GELDI", "GELMEDI"), false)
assert.equal(canChangeStatus("IPTAL", "PLANLANDI"), true)
assert.equal(canEditAppointment("GELMEDI"), true)
assert.equal(canEditAppointment("GELDI"), false)

const form = { parentRelation: "ANNE", parentName: " Ayşe Örnek ", date: "2027-01-12", time: "14:30" }
const ok = validateAppointment(form)
assert.ok(ok.ok && ok.data.parentName === "Ayşe Örnek" && ok.data.note === null)
assert.equal(validateAppointment({ ...form, parentName: " " }).ok, false)
assert.equal(validateAppointment({ ...form, parentRelation: "X" }).ok, false)
assert.equal(validateAppointment(null).ok, false)

const students = [
  { id: "1", firstName: "İREM", lastName: "IŞIK", tcNumber: "123", grade: "5. Sınıf" },
  { id: "2", firstName: "Çağrı", lastName: "Yılmaz", tcNumber: "456", grade: "10. Sınıf" },
]
const ids = (q: string) => matchStudents(students, q).map((s) => s.id).join()
assert.equal(ids("irem ışık"), "1")
assert.equal(ids("isik irem"), "1")
assert.equal(ids("cagri yil"), "2")
assert.equal(ids("456"), "2")
assert.equal(ids("  "), "1,2")
assert.equal(ids("yok"), "")
console.log("renewal-appointments: tamam")
