/**
 * Project Participation sertifikası — öğrenci başına tek sayfa.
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

export interface ProjeKatilimParticipant extends BaseCertParticipant {
  /** Proje içindeki rolü (varsa sertifikada gösterilir) */
  projectRole?: string | null
}

export interface ProjeKatilimCertData {
  projectDescription: string
  /** Proje adı (faaliyet başlığı); verilmezse açıklama kullanılır */
  projectTitle?: string
  startDate: string
  endDate: string
  teacherName: string
  achievementLevel: string
  createdAt: string
  participants: ProjeKatilimParticipant[]
}

export function buildProjeKatilimCertificateHTML(data: ProjeKatilimCertData): string {
  const level = data.achievementLevel?.trim() || "—"
  const title = data.projectTitle?.trim() || ""
  return renderCertificateDocument(
    "Project Participation Certificate",
    data.participants.map((p) => {
      const role = p.projectRole?.trim()
      return {
        page: {
          kind: "Participation",
          programmeKind: "IB Project",
          recipient: p,
          statement: `has successfully taken part in the project${title ? ` ${b(title)}` : ""}${
            role ? ` as ${b(role)}` : ""
          }, carried out ${periodSentence(data.startDate, data.endDate)} under the supervision of ${b(
            data.teacherName
          )}, and has met the expectations of the programme through active involvement and consistent effort. Their contribution has been evaluated as ${b(
            level
          )} within the project criteria. The evidence of their participation and project outcomes is provided in the attached file.`,
          quote: { label: "Project Description", text: data.projectDescription?.trim() || title || "—" },
          highlights: [{ value: level, label: "Achievement Level" }, ...(role ? [{ value: role, label: "Role" }] : [])],
          details: [
            { label: "Period", value: periodShort(data.startDate, data.endDate) },
            { label: "Teacher", value: data.teacherName },
            { label: "Organised by", value: "Levent College" },
          ],
          signatures: teacherPrincipalSignatures(data.teacherName, p.grade, "Teacher"),
          certificateNo: stableCertificateNo("PP", data.startDate, title || data.projectDescription, p.tcNumber, fullName(p)),
          issuedAt: data.createdAt,
          startDate: data.startDate,
        },
      }
    })
  )
}
