/**
 * Music Education Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildAnnualProgrammeHTML, type BaseCertParticipant, type CertCommonExtras } from "./shared"

export type MuzikEgitimParticipant = BaseCertParticipant

export interface MuzikEgitimCertData extends CertCommonExtras {
  title: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: MuzikEgitimParticipant[]
}

export function buildMuzikEgitimCertificateHTML(data: MuzikEgitimCertData): string {
  return buildAnnualProgrammeHTML(data, {
    documentTitle: "Music Education Certificate",
    code: "MU",
    programmeKind: "Music Education · Annual Curriculum",
    programmeName: "Music Education",
  })
}
