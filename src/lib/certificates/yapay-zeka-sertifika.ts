/**
 * Artificial Intelligence Education Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras, proficiencyBand } from "./shared"

export interface YapayZekaCertParticipant extends BaseCertParticipant {
  score: number
}

export interface YapayZekaCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: YapayZekaCertParticipant[]
}

export function buildYapayZekaCertificateHTML(data: YapayZekaCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "Artificial Intelligence Education Certificate",
    code: "AI",
    kind: "Achievement",
    programmeKind: "Artificial Intelligence Education",
    defaultWeeks: 40,
    level: proficiencyBand,
    levelLabel: "Proficiency Level",
    statement: (_d, score, level) =>
      `has successfully completed the artificial intelligence education programme ${heldSentence(data)}, achieving a score of ${b(score)} out of ${b(100)}. Based on this evaluation, their proficiency level has been determined as ${b(level)}.`,
  })
}
