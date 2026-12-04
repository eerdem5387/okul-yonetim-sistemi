/**
 * Language Education Participation Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras } from "./shared"

export interface LanguageCertParticipant extends BaseCertParticipant {
  score: number
  languageLevel: string
}

export interface LanguageCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: LanguageCertParticipant[]
}

export function buildLanguageCertificateHTML(data: LanguageCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "Language Education Participation Certificate",
    code: "LANG",
    kind: "Participation",
    programmeKind: "Language Education Programme",
    defaultWeeks: 40,
    level: (_s, i) => data.participants[i]?.languageLevel || "—",
    levelLabel: "Proficiency Level",
    statement: (_d, score, level) =>
      `has successfully completed the language education programme ${heldSentence(data)}, achieving a score of ${b(score)} out of ${b(100)}. Based on this evaluation, their proficiency level has been determined as ${b(level)}.`,
  })
}
