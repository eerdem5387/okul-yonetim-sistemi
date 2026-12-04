import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { generatePDF, generateIBActivityReportHTML } from "@/lib/pdf-generator"
import { requireStaffOrIbViewer } from "@/lib/auth/api-guard"
import { getApprovedActivitiesForStudentPdf } from "@/lib/ib-viewer-data"
import { resolveActivityYearScope } from "@/lib/activity-academic-year"

const MAIN_TYPE_LABELS = {
  tr: { education: "Eğitim", event: "Etkinlik", sport: "Spor", competition: "Yarışma" },
  en: { education: "Education", event: "Event", sport: "Sport", competition: "Competition" },
} as const

/**
 * GET /api/ib/pdf/student/:id?lang=tr|en&academicYearId=<id|all>
 * Öğrencinin onaylı faaliyetlerinden IB faaliyet raporu (PDF). IB Viewer veya personel erişebilir.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authGuard = await requireStaffOrIbViewer(request)
  if (!authGuard.ok) return authGuard.response

  try {
    const { id: studentId } = await context.params
    const searchParams = new URL(request.url).searchParams
    const language: "tr" | "en" = searchParams.get("lang") === "en" ? "en" : "tr"
    const scope = await resolveActivityYearScope(searchParams)

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, firstName: true, lastName: true, grade: true, birthDate: true },
    })

    if (!student) {
      return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 })
    }

    const approvedRows = await getApprovedActivitiesForStudentPdf(studentId, scope.eventWhere, language)

    const html = generateIBActivityReportHTML({
      student: {
        firstName: student.firstName,
        lastName: student.lastName,
        grade: student.grade,
        birthDate: student.birthDate ? student.birthDate.toISOString() : null,
      },
      activities: approvedRows.map((row) => ({
        type: MAIN_TYPE_LABELS[language][row.mainTypeLabel],
        title: row.title,
        description: row.description,
        activityDate: row.startDate.toISOString(),
        location: row.location,
        organizer: row.organizerName,
        duration: row.duration,
        participants: row.participantCount,
        outcome: row.outcome,
        evidence: row.evidence,
        notes: null,
        verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
      })),
      language,
    })

    const pdf = await generatePDF(html)

    const sanitizeFileName = (name: string) => name.replace(/[^a-zA-Z0-9-_]/g, "-")
    const safeFirstName = sanitizeFileName(student.firstName)
    const safeLastName = sanitizeFileName(student.lastName)

    const fileName =
      language === "en"
        ? `ib-activity-report-${safeFirstName}-${safeLastName}.pdf`
        : `ib-faaliyet-raporu-${safeFirstName}-${safeLastName}.pdf`

    return new NextResponse(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("Error generating IB activity report PDF:", error)
    return NextResponse.json({ error: "PDF oluşturulamadı" }, { status: 500 })
  }
}
