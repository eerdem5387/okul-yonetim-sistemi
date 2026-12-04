/**
 * English Science Education Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras, scoreBand } from "./shared"

export interface FenCertParticipant extends BaseCertParticipant {
  score: number
}

export interface FenCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: FenCertParticipant[]
}

export function buildFenCertificateHTML(data: FenCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "English Science Education Certificate",
    code: "SCI",
    kind: "Achievement",
    programmeKind: "English Science Education",
    defaultWeeks: 40,
    level: scoreBand,
    levelLabel: "Achievement Level",
    statement: (_d, score, level) =>
      `has successfully engaged in the English science education programme ${heldSentence(data)}, receiving a score of ${b(score)} out of ${b(100)}. Based on this result, their achievement level has been determined as ${b(level)}.`,
  })
}
