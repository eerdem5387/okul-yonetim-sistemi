/**
 * Öğrenci Panosu / veli ekranı için sınav içgörüleri.
 * Yalnızca yayınlanmış sınavlar. Hesaplama saf fonksiyonda (`buildStudentExamInsights`), veritabanı okuması
 * `loadStudentExamInsights`'ta — böylece mantık veritabanı olmadan test edilebilir.
 */
import { prisma } from "@/lib/prisma"

export type SectionInsight = {
  name: string
  net: number
  correct: number
  wrong: number
  blank: number
  /** Aynı sınavdaki tüm öğrencilerin bu derste ortalama neti */
  avgNet: number | null
}

export type ExamInsight = {
  examId: string
  name: string
  examType: string
  examDate: string
  className: string | null
  net: number
  correct: number
  wrong: number
  blank: number
  ranking: number | null
  participants: number
  /** İlk %X (küçük daha iyi) */
  percentile: number | null
  avgNet: number | null
  maxNet: number | null
  sections: SectionInsight[]
  weakOutcomes: OutcomeInsight[]
}

export type OutcomeInsight = {
  subject: string
  topic: string
  learningOutcome: string
  total: number
  correct: number
  rate: number
}

export type StudentExamInsights = {
  /** Tarihe göre eskiden yeniye */
  exams: ExamInsight[]
  /** Tüm sınavlar birleşik, başarı oranına göre düşükten yükseğe */
  outcomes: OutcomeInsight[]
  examTypes: string[]
}

type ScoresJson = {
  sections?: Array<{ name?: string; net?: number; correct?: number; wrong?: number; blank?: number }>
}

export type InsightInputResult = {
  examId: string
  netScore: number | null
  correctCount: number | null
  wrongCount: number | null
  blankCount: number | null
  ranking: number | null
  percentile: number | null
  scores: unknown
  exam: { id: string; name: string; examType: string; examDate: Date; className: string | null }
  answers: Array<{
    isCorrect: boolean | null
    outcome: { id: string; subject: string; topic: string; learningOutcome: string } | null
  }>
}

export type InsightPeerResult = { examId: string; netScore: number | null; scores: unknown }

export const WEAK_OUTCOME_THRESHOLD = 0.5

const round2 = (n: number) => Math.round(n * 100) / 100

function sectionsOf(scores: unknown): NonNullable<ScoresJson["sections"]> {
  const s = (scores as ScoresJson | null)?.sections
  return Array.isArray(s) ? s : []
}

function mean(values: number[]): number | null {
  return values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null
}

function outcomeStats(answers: InsightInputResult["answers"]): Map<string, OutcomeInsight> {
  const map = new Map<string, OutcomeInsight>()
  for (const a of answers) {
    const o = a.outcome
    if (!o) continue
    const cur = map.get(o.id) ?? {
      subject: o.subject,
      topic: o.topic,
      learningOutcome: o.learningOutcome,
      total: 0,
      correct: 0,
      rate: 0,
    }
    cur.total++
    if (a.isCorrect) cur.correct++
    cur.rate = cur.correct / cur.total
    map.set(o.id, cur)
  }
  return map
}

export function buildStudentExamInsights(
  results: InsightInputResult[],
  peers: InsightPeerResult[]
): StudentExamInsights {
  const peersByExam = new Map<string, InsightPeerResult[]>()
  for (const p of peers) {
    const list = peersByExam.get(p.examId) ?? []
    list.push(p)
    peersByExam.set(p.examId, list)
  }

  const overall = new Map<string, OutcomeInsight>()

  const exams = [...results]
    .sort((a, b) => a.exam.examDate.getTime() - b.exam.examDate.getTime())
    .map((r): ExamInsight => {
      const examPeers = peersByExam.get(r.examId) ?? []
      const peerNets = examPeers.map((p) => p.netScore).filter((n): n is number => n != null)

      // Ders ortalamaları: ders adına göre
      const sectionNets = new Map<string, number[]>()
      for (const p of examPeers) {
        for (const s of sectionsOf(p.scores)) {
          if (!s.name || typeof s.net !== "number") continue
          const list = sectionNets.get(s.name) ?? []
          list.push(s.net)
          sectionNets.set(s.name, list)
        }
      }

      const perExam = outcomeStats(r.answers)
      for (const [id, o] of perExam) {
        const cur = overall.get(id) ?? { ...o, total: 0, correct: 0, rate: 0 }
        cur.total += o.total
        cur.correct += o.correct
        cur.rate = cur.correct / cur.total
        overall.set(id, cur)
      }

      return {
        examId: r.examId,
        name: r.exam.name,
        examType: r.exam.examType,
        examDate: r.exam.examDate.toISOString(),
        className: r.exam.className,
        net: round2(r.netScore ?? 0),
        correct: r.correctCount ?? 0,
        wrong: r.wrongCount ?? 0,
        blank: r.blankCount ?? 0,
        ranking: r.ranking,
        participants: examPeers.length,
        percentile: r.percentile,
        avgNet: mean(peerNets),
        maxNet: peerNets.length ? round2(Math.max(...peerNets)) : null,
        sections: sectionsOf(r.scores)
          .filter((s) => s.name)
          .map((s) => ({
            name: s.name!,
            net: round2(s.net ?? 0),
            correct: s.correct ?? 0,
            wrong: s.wrong ?? 0,
            blank: s.blank ?? 0,
            avgNet: mean(sectionNets.get(s.name!) ?? []),
          })),
        weakOutcomes: [...perExam.values()]
          .filter((o) => o.rate < WEAK_OUTCOME_THRESHOLD)
          .sort((a, b) => a.rate - b.rate),
      }
    })

  return {
    exams,
    outcomes: [...overall.values()].sort((a, b) => a.rate - b.rate || b.total - a.total),
    examTypes: [...new Set(exams.map((e) => e.examType))],
  }
}

/** Öğrencinin yayınlanmış sınav sonuçları + aynı sınavlardaki tüm sonuçlar (ortalamalar için). */
export async function loadStudentExamInsights(studentId: string): Promise<StudentExamInsights> {
  const results = await prisma.examResult.findMany({
    where: { studentId, exam: { status: "PUBLISHED" } },
    select: {
      examId: true,
      netScore: true,
      correctCount: true,
      wrongCount: true,
      blankCount: true,
      ranking: true,
      percentile: true,
      scores: true,
      exam: {
        select: { id: true, name: true, examType: true, examDate: true, class: { select: { name: true } } },
      },
      answers: {
        select: {
          isCorrect: true,
          question: { select: { outcome: { select: { id: true, subject: true, topic: true, learningOutcome: true } } } },
        },
      },
    },
  })

  const examIds = results.map((r) => r.examId)
  const peers = examIds.length
    ? await prisma.examResult.findMany({
        where: { examId: { in: examIds } },
        select: { examId: true, netScore: true, scores: true },
      })
    : []

  return buildStudentExamInsights(
    results.map((r) => ({
      examId: r.examId,
      netScore: r.netScore,
      correctCount: r.correctCount,
      wrongCount: r.wrongCount,
      blankCount: r.blankCount,
      ranking: r.ranking,
      percentile: r.percentile,
      scores: r.scores,
      exam: {
        id: r.exam.id,
        name: r.exam.name,
        examType: r.exam.examType,
        examDate: r.exam.examDate,
        className: r.exam.class?.name ?? null,
      },
      answers: r.answers.map((a) => ({ isCorrect: a.isCorrect, outcome: a.question?.outcome ?? null })),
    })),
    peers
  )
}
