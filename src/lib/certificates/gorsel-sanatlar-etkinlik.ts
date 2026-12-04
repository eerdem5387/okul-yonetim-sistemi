/**
 * Certificate of Artwork Creation (Visual Arts) — öğrenci başına sertifika sayfası + (varsa) eser fotoğrafı ek sayfası.
 */
import { buildCreationHTML, type BaseCertParticipant } from "./shared"

export interface GorselSanatlarEtkinlikParticipant extends BaseCertParticipant {
  artworkDescription: string
  participationPhotoUrl: string
}

export interface GorselSanatlarEtkinlikCertData {
  title: string
  startDate: string
  endDate: string
  teacherName: string
  createdAt: string
  participants: GorselSanatlarEtkinlikParticipant[]
}

export function buildGorselSanatlarEtkinlikCertificateHTML(data: GorselSanatlarEtkinlikCertData): string {
  return buildCreationHTML(data, {
    documentTitle: "Certificate of Artwork Creation (Visual Arts)",
    code: "AC",
    kind: "Artwork Creation",
    programmeKind: "Visual Arts",
    workNoun: "the artwork",
    evidenceNoun: "visual",
    descriptionLabel: "Artwork Description",
    attachmentTitle: "Artwork Visual Attachment",
  })
}
