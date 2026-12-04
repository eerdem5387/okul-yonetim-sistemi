/**
 * Tournament Participation sertifikası — öğrenci başına tek sayfa.
 */
import { renderCertificateDocument } from "./design"
import {
  b,
  fullName,
  periodSentence,
  periodShort,
  stableCertificateNo,
  teacherPrincipalSignatures,
  type BaseCertParticipant,
} from "./shared"

export type TurnuvaKatilimParticipant = BaseCertParticipant

export interface TurnuvaKatilimCertData {
  tournamentDescription: string
  /** Turnuva adı (faaliyet başlığı); verilmezse açıklama kullanılır */
  tournamentTitle?: string
  startDate: string
  endDate: string
  teacherName: string
  createdAt: string
  participants: TurnuvaKatilimParticipant[]
}

export function tournamentNames(data: { tournamentDescription: string; tournamentTitle?: string }) {
  const title = data.tournamentTitle?.trim() || data.tournamentDescription?.trim() || "the tournament"
  const description = data.tournamentDescription?.trim()
  return { title, description: description && description !== title ? description : "" }
}

export function buildTurnuvaKatilimCertificateHTML(data: TurnuvaKatilimCertData): string {
  const { title, description } = tournamentNames(data)
  return renderCertificateDocument(
    "Tournament Participation Certificate",
    data.participants.map((p) => ({
      page: {
        kind: "Participation",
        programmeKind: "Tournament & Competition",
        recipient: p,
        statement: `has participated in ${b(title)}, held ${periodSentence(data.startDate, data.endDate)}, representing Levent College under the guidance of ${b(
          data.teacherName
        )}. The evidence included in the attached file verifies their own effort and performance throughout the process.`,
        quote: description ? { label: "Tournament Description", text: description } : undefined,
        details: [
          { label: "Tournament", value: title },
          { label: "Period", value: periodShort(data.startDate, data.endDate) },
          { label: "Teacher", value: data.teacherName },
        ],
        signatures: teacherPrincipalSignatures(data.teacherName, p.grade, "Teacher"),
        certificateNo: stableCertificateNo("TP", data.startDate, title, p.tcNumber, fullName(p)),
        issuedAt: data.createdAt,
        startDate: data.startDate,
      },
    }))
  )
}
