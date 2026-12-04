/**
 * English Mathematics Education Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras, scoreBand } from "./shared"

export interface MatematikCertParticipant extends BaseCertParticipant {
  score: number
}

export interface MatematikCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: MatematikCertParticipant[]
}

export function buildMatematikCertificateHTML(data: MatematikCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "English Mathematics Education Certificate",
    code: "MAT",
    kind: "Achievement",
    programmeKind: "English Mathematics Education",
    defaultWeeks: 20,
    level: scoreBand,
    levelLabel: "Achievement Level",
    statement: (_d, score, level) =>
      `has successfully engaged in the English mathematics education programme ${heldSentence(data)}, receiving a score of ${b(score)} out of ${b(100)}. Based on this result, their achievement level has been determined as ${b(level)}.`,
  })
}
