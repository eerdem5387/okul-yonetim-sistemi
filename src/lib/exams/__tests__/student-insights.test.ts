import { buildStudentExamInsights, type InsightInputResult } from "../student-insights"

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error("BAŞARISIZ: " + msg)
}

const outcome = (id: string) => ({ id, subject: "Mat", topic: id, learningOutcome: `${id} kazanımı` })
const result = (examId: string, date: string, net: number, sections: Array<[string, number]>, answers: InsightInputResult["answers"]): InsightInputResult => ({
  examId,
  netScore: net,
  correctCount: 10,
  wrongCount: 2,
  blankCount: 1,
  ranking: 3,
  percentile: 12.5,
  scores: { sections: sections.map(([name, n]) => ({ name, net: n, correct: 1, wrong: 0, blank: 0 })) },
  exam: { id: examId, name: examId, examType: "LGS", examDate: new Date(date), className: null },
  answers,
})

const r2 = result("e2", "2026-11-01", 50, [["Türkçe", 15], ["Mat", 10]], [
  { isCorrect: true, outcome: outcome("k1") },
  { isCorrect: false, outcome: outcome("k2") },
  { isCorrect: false, outcome: outcome("k2") },
])
const r1 = result("e1", "2026-10-01", 40, [["Türkçe", 12]], [
  { isCorrect: false, outcome: outcome("k1") },
  { isCorrect: null, outcome: null },
])
const peers = [
  { examId: "e1", netScore: 40, scores: r1.scores },
  { examId: "e1", netScore: 20, scores: { sections: [{ name: "Türkçe", net: 8 }] } },
  { examId: "e2", netScore: 50, scores: r2.scores },
  { examId: "e2", netScore: 30, scores: { sections: [{ name: "Türkçe", net: 5 }, { name: "Mat", net: 6 }] } },
  { examId: "e2", netScore: null, scores: null },
]

const ins = buildStudentExamInsights([r2, r1], peers)
assert(ins.exams.map((e) => e.examId).join() === "e1,e2", "tarihe göre eskiden yeniye")
assert(ins.exams[0].avgNet === 30 && ins.exams[0].maxNet === 40, `e1 ortalama/en yüksek: ${JSON.stringify(ins.exams[0])}`)
assert(ins.exams[1].participants === 3 && ins.exams[1].avgNet === 40, "net'i olmayan katılımcı ortalamaya girmez")
const tr = ins.exams[1].sections.find((s) => s.name === "Türkçe")!
assert(tr.net === 15 && tr.avgNet === 10, `ders ortalaması ${JSON.stringify(tr)}`)
assert(ins.exams[1].weakOutcomes.length === 1 && ins.exams[1].weakOutcomes[0].topic === "k2", "sınav içi zayıf kazanım")
const k1 = ins.outcomes.find((o) => o.topic === "k1")!
assert(k1.total === 2 && k1.correct === 1 && k1.rate === 0.5, `kazanım sınavlar arası birleşir ${JSON.stringify(k1)}`)
assert(ins.outcomes[0].topic === "k2", "en zayıf kazanım önce")
assert(ins.examTypes.join() === "LGS", "sınav türleri")
assert(buildStudentExamInsights([], []).exams.length === 0, "boş")
console.log("student insights OK")
