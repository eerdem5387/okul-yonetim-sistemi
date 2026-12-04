/**
 * Handball Training Participation Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras, scoreBand } from "./shared"

export interface HentbolEgitimParticipant extends BaseCertParticipant {
  score: number
}

export interface HentbolEgitimCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: HentbolEgitimParticipant[]
}

export function buildHentbolEgitimCertificateHTML(data: HentbolEgitimCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "Handball Training Participation Certificate",
    code: "HB",
    kind: "Participation",
    programmeKind: "Handball Training Programme",
    defaultWeeks: 40,
    level: scoreBand,
    levelLabel: "Performance Level",
    statement: (_d, score, level) =>
      `has successfully completed the Levent College IB handball annual training programme ${heldSentence(data)}, achieving a score of ${b(score)} out of ${b(100)}. Based on technical, tactical and physical criteria assessed throughout the programme, their performance level has been determined as ${b(level)}.`,
  })
}
