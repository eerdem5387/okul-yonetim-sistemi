/**
 * Tournament Achievement sertifikası — yalnızca derece girilmiş öğrenciler için, öğrenci başına tek sayfa.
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
import { tournamentNames } from "./turnuva-katilim"

export interface TurnuvaBasariParticipant extends BaseCertParticipant {
  /** Serbest metin derece, örn. "1st", "Runner-up" */
  placement: string
}

export interface TurnuvaBasariCertData {
  tournamentDescription: string
  tournamentTitle?: string
  totalParticipants: number
  startDate: string
  endDate: string
  teacherName: string
  createdAt: string
  participants: TurnuvaBasariParticipant[]
}

export function buildTurnuvaBasariCertificateHTML(data: TurnuvaBasariCertData): string {
  const { title, description } = tournamentNames(data)
  const total = Number(data.totalParticipants) || 0
  return renderCertificateDocument(
    "Tournament Achievement Certificate",
    data.participants.map((p) => {
      const placement = p.placement?.trim() || "—"
      return {
        page: {
          kind: "Achievement",
          programmeKind: "Tournament & Competition",
          recipient: p,
          statement: `has achieved ${b(placement)}${
            /place|award|prize|player|medal|winner|champion|finalist|runner/i.test(placement) ? "" : " place"
          } in ${b(title)}, held ${periodSentence(
            data.startDate,
            data.endDate
          )} with a total of ${b(total)} participants. Throughout the competition they demonstrated strong effort, skill and determination. The evidence of their performance and results is provided in the attached file.`,
          quote: description ? { label: "Tournament Description", text: description } : undefined,
          highlights: [
            { value: placement, label: "Placement" },
            { value: String(total), label: "Participants" },
          ],
          details: [
            { label: "Tournament", value: title },
            { label: "Period", value: periodShort(data.startDate, data.endDate) },
            { label: "Teacher", value: data.teacherName },
          ],
          signatures: teacherPrincipalSignatures(data.teacherName, p.grade, "Teacher"),
          certificateNo: stableCertificateNo("TA", data.startDate, title, p.tcNumber, fullName(p)),
          issuedAt: data.createdAt,
          startDate: data.startDate,
        },
      }
    })
  )
}
