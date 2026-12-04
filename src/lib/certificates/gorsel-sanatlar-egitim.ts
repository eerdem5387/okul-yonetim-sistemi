/**
 * Visual Arts Education sertifikası — öğrenci başına tek sayfa.
 * İmzalar: Okul Müdürü + Müdür Yardımcısı (önceki belgeyle aynı).
 */
import { renderCertificateDocument } from "./design"
import {
  b,
  formatCertDate,
  fullName,
  heldSentence,
  periodShort,
  principalFor,
  stableCertificateNo,
  type BaseCertParticipant,
  type CertCommonExtras,
} from "./shared"

export type GorselSanatlarEgitimParticipant = BaseCertParticipant

export interface GorselSanatlarEgitimCertData extends CertCommonExtras {
  title: string
  description: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  numberOfArtworks: number
  vicePrincipalName: string
  /**
   * Faaliyetin toplam katılımcı sayısı. Tek öğrencinin sertifikası alınırken de doğru sayı yazılsın diye
   * ayrıca verilir; verilmezse participants.length kullanılır.
   */
  totalParticipants?: number
  participants: GorselSanatlarEgitimParticipant[]
}

export function buildGorselSanatlarEgitimCertificateHTML(data: GorselSanatlarEgitimCertData): string {
  const total = data.totalParticipants ?? data.participants.length
  const artworks = Number(data.numberOfArtworks) || 0
  return renderCertificateDocument(
    "Visual Arts Education Certificate",
    data.participants.map((p) => ({
      page: {
        kind: "Participation",
        programmeKind: "Visual Arts Education",
        recipient: p,
        statement: `has participated in the visual arts education programme ${heldSentence(data)}, contributing to a collective body of ${b(
          artworks
        )} artworks produced by ${b(total)} participants.`,
        highlights: [
          { value: String(artworks), label: "Artworks" },
          { value: String(total), label: "Participants" },
          { value: periodShort(data.startDate, data.endDate), label: "Implementation" },
        ],
        details: [
          { label: "Event", value: data.title },
          { label: "Instructor", value: data.teacherName },
          { label: "Approval Date", value: formatCertDate(data.createdAt) },
        ],
        signatures: [
          { name: principalFor(p.grade), title: "School Principal" },
          { name: data.vicePrincipalName?.trim() || "", title: "Vice Principal" },
        ],
        certificateNo: stableCertificateNo("VA", data.startDate, data.title, p.tcNumber, fullName(p)),
        issuedAt: data.createdAt,
        startDate: data.startDate,
      },
    }))
  )
}
