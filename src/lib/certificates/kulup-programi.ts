/**
 * Club Programme Certificate — öğrenci başına tek sayfa (ortak Levent College tasarımı: ./design.ts).
 */
import { buildAnnualProgrammeHTML, type BaseCertParticipant, type CertCommonExtras } from "./shared"

export type KulupProgramiParticipant = BaseCertParticipant

export interface KulupProgramiCertData extends CertCommonExtras {
  /** İngilizce program adı, örn. "Choir" */
  programmeName: string
  title: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: KulupProgramiParticipant[]
}

export function buildKulupProgramiCertificateHTML(data: KulupProgramiCertData): string {
  return buildAnnualProgrammeHTML(data, {
    documentTitle: "Club Programme Certificate",
    code: "KP",
    programmeKind: `${data.programmeName} · Annual Club Programme`,
    programmeName: data.programmeName,
  })
}
