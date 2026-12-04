/**
 * Volleyball Training Participation Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras, scoreBand } from "./shared"

export interface VoleybolEgitimParticipant extends BaseCertParticipant {
  score: number
}

export interface VoleybolEgitimCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: VoleybolEgitimParticipant[]
}

export function buildVoleybolEgitimCertificateHTML(data: VoleybolEgitimCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "Volleyball Training Participation Certificate",
    code: "VB",
    kind: "Participation",
    programmeKind: "Volleyball Training Programme",
    defaultWeeks: 40,
    level: scoreBand,
    levelLabel: "Performance Level",
    statement: (_d, score, level) =>
      `has successfully completed the Levent College IB volleyball annual training programme ${heldSentence(data)}, achieving a score of ${b(score)} out of ${b(100)}. Based on technical skills — serve, receive, attack and block — and tactical awareness in team play, their performance level has been determined as ${b(level)}.`,
  })
}
