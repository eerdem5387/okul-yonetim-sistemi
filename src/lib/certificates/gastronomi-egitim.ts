/**
 * Gastronomy Education Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildAnnualProgrammeHTML, type BaseCertParticipant, type CertCommonExtras } from "./shared"

export type GastronomiEgitimParticipant = BaseCertParticipant

export interface GastronomiEgitimCertData extends CertCommonExtras {
  title: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: GastronomiEgitimParticipant[]
}

export function buildGastronomiEgitimCertificateHTML(data: GastronomiEgitimCertData): string {
  return buildAnnualProgrammeHTML(data, {
    documentTitle: "Gastronomy Education Certificate",
    code: "GA",
    programmeKind: "Gastronomy Education · Annual Curriculum",
    programmeName: "Gastronomy Education",
  })
}
