/**
 * Robotics Education Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildScoredEducationHTML, heldSentence, b, type BaseCertParticipant, type CertCommonExtras, proficiencyBand } from "./shared"

export interface RobotikCertParticipant extends BaseCertParticipant {
  score: number
}

export interface RobotikCertData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: RobotikCertParticipant[]
}

export function buildRobotikCertificateHTML(data: RobotikCertData): string {
  return buildScoredEducationHTML(data, {
    documentTitle: "Robotics Education Certificate",
    code: "ROB",
    kind: "Achievement",
    programmeKind: "Electronics & Robotics Education",
    defaultWeeks: 40,
    level: proficiencyBand,
    levelLabel: "Proficiency Level",
    statement: (_d, score, level) =>
      `has successfully completed the robotics education programme ${heldSentence(data)}, achieving a score of ${b(score)} out of ${b(100)}. Based on this evaluation, their proficiency level has been determined as ${b(level)}.`,
  })
}
