/**
 * Certificate of Culinary Creation — öğrenci başına sertifika sayfası + (varsa) eser fotoğrafı ek sayfası.
 */
import { buildCreationHTML, type BaseCertParticipant } from "./shared"

export interface GastronomiEtkinlikParticipant extends BaseCertParticipant {
  artworkDescription: string
  participationPhotoUrl: string
}

export interface GastronomiEtkinlikCertData {
  title: string
  startDate: string
  endDate: string
  teacherName: string
  createdAt: string
  participants: GastronomiEtkinlikParticipant[]
}

export function buildGastronomiEtkinlikCertificateHTML(data: GastronomiEtkinlikCertData): string {
  return buildCreationHTML(data, {
    documentTitle: "Certificate of Culinary Creation",
    code: "GE",
    kind: "Culinary Creation",
    programmeKind: "Gastronomy",
    workNoun: "the culinary work",
    evidenceNoun: "visual",
    descriptionLabel: "Dish / Culinary Work Description",
    attachmentTitle: "Culinary Work Visual Attachment",
  })
}
