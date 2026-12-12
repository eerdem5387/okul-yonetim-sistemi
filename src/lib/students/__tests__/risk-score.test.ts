import assert from "node:assert/strict"
import { computeRiskScore, riskLevel } from "../risk-score"

const base = { attendanceTotal: 0, absences: 0, absencesRecent14: 0, absencesPrev14: 0, lastNets: [], homeworkDue: 0, homeworkMissed: 0, negativeComments: 0 }

assert.deepEqual(computeRiskScore(base), { score: 0, reasons: [] })

// %15 devamsızlık → 30 puan; artış → +10
let r = computeRiskScore({ ...base, attendanceTotal: 100, absences: 15, absencesRecent14: 10, absencesPrev14: 5 })
assert.equal(r.score, 40)
assert.equal(r.reasons[0]!.kind, "attendance")

// Az kayıtla devamsızlık oranı hesaplanmaz
assert.equal(computeRiskScore({ ...base, attendanceTotal: 5, absences: 3 }).score, 0)

// Net düşüşü %25 → 25, alt %20 → 10
r = computeRiskScore({ ...base, lastNets: [{ examName: "D2", net: 30, percentile: 85 }, { examName: "D1", net: 40, percentile: 50 }] })
assert.equal(r.score, 35)

// Ödev ve görüş; üst sınır 100
r = computeRiskScore({
  attendanceTotal: 100, absences: 40, absencesRecent14: 30, absencesPrev14: 10,
  lastNets: [{ examName: "D2", net: 10, percentile: 95 }, { examName: "D1", net: 40, percentile: 40 }],
  homeworkDue: 10, homeworkMissed: 8, negativeComments: 3,
})
assert.equal(r.score, 100)
assert.equal(riskLevel(100), "high")
assert.equal(riskLevel(30), "medium")
assert.equal(riskLevel(10), "low")

console.log("risk score: ok")
