/**
 * Physical Education Participation Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras, scoreBand } from "./shared"

export interface BedenEgitimParticipant extends BaseCertParticipant {
  score: number
}

export interface BedenEgitimCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: BedenEgitimParticipant[]
}

export function buildBedenEgitimCertificateHTML(data: BedenEgitimCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "Physical Education Participation Certificate",
    code: "PE",
    kind: "Participation",
    programmeKind: "Physical Education Programme",
    defaultWeeks: 40,
    level: scoreBand,
    levelLabel: "Attainment Level",
    statement: (_d, score, level) =>
      `has successfully completed the Levent College IB physical education annual curriculum ${heldSentence(data)}, achieving a score of ${b(score)} out of ${b(100)}. Based on a holistic assessment of participation, effort and skill development, their attainment level has been determined as ${b(level)}.`,
  })
}
