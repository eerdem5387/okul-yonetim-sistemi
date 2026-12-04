/**
 * Educational Visit (Gezi) katılım sertifikası — öğrenci başına tek sayfa.
 */
import { renderCertificateDocument } from "./design"
import {
  b,
  durationHighlight,
  fullName,
  periodSentence,
  periodShort,
  stableCertificateNo,
  teacherPrincipalSignatures,
  type BaseCertParticipant,
  type CertCommonExtras,
} from "./shared"
import { describeProgrammeDuration } from "./duration"

export type GeziCertParticipant = BaseCertParticipant

export interface GeziCertData extends CertCommonExtras {
  title: string
  description: string
  startDate: string
  endDate: string
  teacherName: string
  createdAt: string
  participants: GeziCertParticipant[]
}

export function buildGeziCertificateHTML(data: GeziCertData): string {
  const duration =
    data.programmeDuration ??
    describeProgrammeDuration({ mainType: "GEZI", subtype: null, startDate: data.startDate, endDate: data.endDate })
  const description = data.description?.trim() && data.description.trim() !== data.title.trim() ? data.description.trim() : ""
  return renderCertificateDocument(
    "Educational Visit Participation Certificate",
    data.participants.map((p) => ({
      page: {
        kind: "Participation",
        programmeKind: "Educational Field Trip",
        recipient: p,
        statement: `has successfully attended and completed the educational field trip ${b(data.title)}, organised by the Levent College IB Programme ${periodSentence(
          data.startDate,
          data.endDate
        )} and accompanied by ${b(data.teacherName)}.`,
        quote: description ? { label: "Trip Description", text: description } : undefined,
        highlights: description ? undefined : [durationHighlight(duration), { value: periodShort(data.startDate, data.endDate), label: "Date" }],
        details: [
          { label: "Visit", value: data.title },
          { label: "Duration", value: duration.text },
          { label: "Teacher", value: data.teacherName },
        ],
        signatures: teacherPrincipalSignatures(data.teacherName, p.grade, "Teacher"),
        certificateNo: stableCertificateNo("EV", data.startDate, data.title, p.tcNumber, fullName(p)),
        issuedAt: data.createdAt,
        startDate: data.startDate,
      },
    }))
  )
}
