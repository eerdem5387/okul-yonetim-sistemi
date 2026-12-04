/**
 * Certificate of Artwork Creation (Music) — öğrenci başına sertifika sayfası + (varsa) eser fotoğrafı ek sayfası.
 */
import { buildCreationHTML, type BaseCertParticipant } from "./shared"

export interface MuzikEserIcraParticipant extends BaseCertParticipant {
  artworkDescription: string
  participationPhotoUrl: string
}

export interface MuzikEserIcraCertData {
  title: string
  startDate: string
  endDate: string
  teacherName: string
  createdAt: string
  participants: MuzikEserIcraParticipant[]
}

export function buildMuzikEserIcraCertificateHTML(data: MuzikEserIcraCertData): string {
  return buildCreationHTML(data, {
    documentTitle: "Certificate of Artwork Creation (Music)",
    code: "MI",
    kind: "Artwork Creation",
    programmeKind: "Music",
    workNoun: "the musical work",
    evidenceNoun: "digital evidence",
    descriptionLabel: "Artwork Description",
    attachmentTitle: "Artwork Evidence Attachment",
  })
}
