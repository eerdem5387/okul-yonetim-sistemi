/**
 * Basketball Training Participation Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras, scoreBand } from "./shared"

export interface BasketbolEgitimParticipant extends BaseCertParticipant {
  score: number
}

export interface BasketbolEgitimCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: BasketbolEgitimParticipant[]
}

export function buildBasketbolEgitimCertificateHTML(data: BasketbolEgitimCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "Basketball Training Participation Certificate",
    code: "BB",
    kind: "Participation",
    programmeKind: "Basketball Training Programme",
    defaultWeeks: 40,
    level: scoreBand,
    levelLabel: "Performance Level",
    statement: (_d, score, level) =>
      `has successfully completed the Levent College IB basketball annual training programme ${heldSentence(data)}, achieving a score of ${b(score)} out of ${b(100)}. Based on this evaluation, their performance level has been determined as ${b(level)}.`,
  })
}
