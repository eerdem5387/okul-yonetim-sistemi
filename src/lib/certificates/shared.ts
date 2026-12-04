/**
 * Sertifika şablonlarının ortak parçaları. Tüm metinler faaliyet ve öğrenci verisinden üretilir.
 */
import { getPrincipalByGrade } from "@/lib/activity-types-config"
import {
  b,
  formatCertDate,
  periodSentence,
  periodShort,
  renderCertificateDocument,
  stableCertificateNo,
  type CertificateDetail,
  type CertificateHighlight,
  type CertificatePage,
  type CertificateSignature,
  type StudentCertificate,
} from "./design"
import type { ProgrammeDuration } from "./duration"

export type { ProgrammeDuration }

export interface BaseCertParticipant {
  firstName: string
  lastName: string
  tcNumber: string
  grade: string
}

/** Tüm sertifika verilerinde ortak isteğe bağlı alanlar */
export interface CertCommonExtras {
  /** Faaliyete göre hesaplanmış süre; yoksa şablonun varsayılanı kullanılır */
  programmeDuration?: ProgrammeDuration | null
}

export function principalFor(grade: string): string {
  return getPrincipalByGrade(grade || "")
}

export function fullName(p: { firstName: string; lastName: string }): string {
  return `${p.firstName} ${p.lastName}`.trim()
}

export function durationOrDefault(d: ProgrammeDuration | null | undefined, fallbackWeeks: number): ProgrammeDuration {
  return d ?? { value: String(fallbackWeeks), unit: "weeks", text: `${fallbackWeeks} weeks` }
}

export function durationHighlight(d: ProgrammeDuration, label = "Duration"): CertificateHighlight {
  return { value: d.value, suffix: d.unit || undefined, label }
}

export function teacherPrincipalSignatures(
  teacherName: string,
  grade: string,
  teacherTitle = "Instructor"
): [CertificateSignature, CertificateSignature] {
  return [
    { name: teacherName, title: teacherTitle },
    { name: principalFor(grade), title: "School Principal" },
  ]
}

/** 90+ Excellent … (spor, fen, matematik) */
export function scoreBand(score: number): string {
  if (score >= 90) return "Excellent"
  if (score >= 75) return "Very Good"
  if (score >= 60) return "Good"
  if (score >= 50) return "Satisfactory"
  return "Needs Improvement"
}

/** 90+ Expert … (robotik, yapay zekâ) */
export function proficiencyBand(score: number): string {
  if (score >= 90) return "Expert"
  if (score >= 75) return "Advanced"
  if (score >= 60) return "Proficient"
  if (score >= 50) return "Developing"
  return "Beginner"
}

export { b, formatCertDate, periodSentence, periodShort, stableCertificateNo }
export type { CertificateDetail, CertificateHighlight, CertificatePage, StudentCertificate }

// ---------------------------------------------------------------------------
// Puanlı eğitim sertifikaları (dil, fen, matematik, robotik, yapay zekâ, spor)
// ---------------------------------------------------------------------------

export interface ScoredEducationData extends CertCommonExtras {
  title: string
  educationDescription: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: (BaseCertParticipant & { score: number })[]
}

export interface ScoredEducationSpec {
  documentTitle: string
  code: string
  kind: string
  programmeKind: string
  defaultWeeks: number
  /** Puan → seviye etiketi */
  level: (score: number, participantIndex: number) => string
  levelLabel: string
  /** "has successfully completed …" cümlesi; ad ve tarih bilgisini içerir */
  statement: (data: ScoredEducationData, score: number, level: string) => string
  programmeLabel?: string
}

export function buildScoredEducationHTML(data: ScoredEducationData, spec: ScoredEducationSpec): string {
  const duration = durationOrDefault(data.programmeDuration, spec.defaultWeeks)
  const students: StudentCertificate[] = data.participants.map((p, i) => {
    const score = Number.isFinite(Number(p.score)) ? Number(p.score) : 0
    const level = spec.level(score, i)
    return {
      page: {
        kind: spec.kind,
        programmeKind: spec.programmeKind,
        recipient: p,
        statement: spec.statement(data, score, level),
        highlights: [
          { value: String(score), suffix: "/100", label: "Final Score" },
          { value: level, label: spec.levelLabel },
          durationHighlight(duration),
        ],
        details: [
          { label: spec.programmeLabel ?? "Programme", value: data.educationDescription || data.title },
          { label: "Instructor", value: data.teacherName },
          { label: "Organised by", value: data.organizerName },
        ],
        signatures: teacherPrincipalSignatures(data.teacherName, p.grade),
        certificateNo: stableCertificateNo(spec.code, data.startDate, data.title, p.tcNumber, fullName(p)),
        issuedAt: data.createdAt,
        startDate: data.startDate,
      },
    }
  })
  return renderCertificateDocument(spec.documentTitle, students)
}

/** Ortak açılış: "… the {programme} {title}, held from … under the instruction of …" */
export function heldSentence(data: { title: string; startDate: string; endDate: string; teacherName: string }, verb = "instruction") {
  return `${b(data.title)} at Levent College, held ${periodSentence(data.startDate, data.endDate)} under the ${verb} of ${b(data.teacherName)}`
}

// ---------------------------------------------------------------------------
// Yıllık müfredat programları (müzik eğitimi, gastronomi eğitimi, kulüp programları)
// ---------------------------------------------------------------------------

export interface AnnualProgrammeData extends CertCommonExtras {
  title: string
  startDate: string
  endDate: string
  teacherName: string
  organizerName: string
  createdAt: string
  participants: BaseCertParticipant[]
}

export function buildAnnualProgrammeHTML(
  data: AnnualProgrammeData,
  spec: { documentTitle: string; code: string; programmeKind: string; programmeName: string; defaultWeeks?: number }
): string {
  const duration = durationOrDefault(data.programmeDuration, spec.defaultWeeks ?? 40)
  const students: StudentCertificate[] = data.participants.map((p) => ({
    page: {
      kind: "Participation",
      programmeKind: spec.programmeKind,
      recipient: p,
      statement: `has actively participated in ${heldSentence(data, "guidance")}, completing the ${b(
        duration.text
      )} curriculum with commitment and dedication.`,
      highlights: [durationHighlight(duration, "Programme Duration"), { value: academicYearShort(data.startDate), label: "Academic Year" }],
      details: [
        { label: "Programme", value: spec.programmeName },
        { label: "Instructor", value: data.teacherName },
        { label: "Organised by", value: data.organizerName },
      ],
      signatures: teacherPrincipalSignatures(data.teacherName, p.grade),
      certificateNo: stableCertificateNo(spec.code, data.startDate, data.title, p.tcNumber, fullName(p)),
      issuedAt: data.createdAt,
      startDate: data.startDate,
    },
  }))
  return renderCertificateDocument(spec.documentTitle, students)
}

function academicYearShort(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1
  return `${y}–${String(y + 1).slice(-2)}`
}

// ---------------------------------------------------------------------------
// Öğrenci eseri / ürünü sertifikaları (görsel sanatlar, müzik icra, gastronomi etkinlik)
// ---------------------------------------------------------------------------

export interface CreationData {
  title: string
  startDate: string
  endDate: string
  teacherName: string
  createdAt: string
  participants: (BaseCertParticipant & { artworkDescription: string; participationPhotoUrl: string })[]
}

export function buildCreationHTML(
  data: CreationData,
  spec: {
    documentTitle: string
    code: string
    kind: string
    programmeKind: string
    /** "the artwork", "the culinary work" */
    workNoun: string
    /** "visual", "digital evidence" */
    evidenceNoun: string
    descriptionLabel: string
    attachmentTitle: string
  }
): string {
  const students: StudentCertificate[] = data.participants.map((p) => {
    const hasPhoto = !!p.participationPhotoUrl?.trim()
    return {
      page: {
        kind: spec.kind,
        programmeKind: spec.programmeKind,
        recipient: p,
        certifyLine: `This is to certify that ${spec.workNoun} described below was created by`,
        statement: `as part of ${heldSentence(data, "supervision")}.${
          hasPhoto ? ` The ${spec.evidenceNoun} of the work is included on the attached page.` : ""
        } The work reflects the student’s own effort, creativity and production process.`,
        quote: { label: spec.descriptionLabel, text: p.artworkDescription?.trim() || "—" },
        details: [
          { label: "Activity", value: data.title },
          { label: "Period", value: periodShort(data.startDate, data.endDate) },
          { label: "Teacher", value: data.teacherName },
        ],
        signatures: teacherPrincipalSignatures(data.teacherName, p.grade, "Teacher"),
        certificateNo: stableCertificateNo(spec.code, data.startDate, data.title, p.tcNumber, fullName(p)),
        issuedAt: data.createdAt,
        startDate: data.startDate,
      },
      evidence: hasPhoto
        ? { title: spec.attachmentTitle, recipient: p, imageUrl: p.participationPhotoUrl, note: `Attached to: ${data.title}` }
        : null,
    }
  })
  return renderCertificateDocument(spec.documentTitle, students)
}
