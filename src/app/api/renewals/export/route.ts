import { isoDateTR } from "@/lib/dates"
import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import { getRenewalGrades } from "@/lib/renewal-grade-display"

export async function GET(request: NextRequest) {
  const auth = await requireStaffAccess(request, { module: "registrations", action: "export" })
  if (!auth.ok) return auth.response
  try {
    const renewals = await prisma.renewal.findMany({
      include: {
        student: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    })

    const XLSX = await import("xlsx")

    const rows = renewals.map((renewal, index) => {
      const contractData = renewal.contractData as Record<string, unknown> | null
      const student = renewal.student

      const fullName =
        (student ? `${student.firstName} ${student.lastName}` : "") ||
        (contractData?.studentName as string | undefined) ||
        ""

      const tc =
        student?.tcNumber ||
        (contractData?.studentTC as string | undefined) ||
        ""

      const { current: currentGrade, target: targetGrade } = getRenewalGrades({
        student,
        contractData,
      })

      const academicYear =
        (contractData?.academicYear as string | undefined) || ""

      const contractNo =
        (contractData?.contractNo as string | undefined) || ""

      const registrationResponsible =
        (contractData?.registrationResponsible as string | undefined) || ""

      const totalFee =
        (contractData?.totalFee as number | string | undefined) || ""

      const renewalDate =
        (contractData?.registrationDate as string | undefined) ||
        isoDateTR(renewal.createdAt)

      const motherPhone = student?.motherPhone || ""
      const fatherPhone = student?.fatherPhone || ""
      const parentPhone = motherPhone || fatherPhone

      return {
        "Sıra No": index + 1,
        "Öğrenci Ad Soyad": fullName,
        TC: tc,
        "Mevcut sınıf": currentGrade || "",
        "Hedef sınıf": targetGrade || "",
        "Akademik Yıl": academicYear,
        "Sözleşme No": contractNo,
        "Kayıt Yenileme Tarihi": renewalDate,
        "Kayıt Sorumlusu": registrationResponsible,
        "Toplam Ücret": totalFee,
        "Veli Telefonu": parentPhone,
        "Anne Telefonu": motherPhone,
        "Baba Telefonu": fatherPhone,
        "Oluşturma Zamanı": renewal.createdAt.toISOString(),
        "Güncelleme Zamanı": renewal.updatedAt.toISOString(),
      }
    })

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.json_to_sheet(rows)
    XLSX.utils.book_append_sheet(wb, ws, "Kayıt Yenilemeler")
    const wbout: Uint8Array = XLSX.write(wb, {
      type: "array",
      bookType: "xlsx",
    }) as unknown as Uint8Array

    return new NextResponse(Buffer.from(wbout), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          "attachment; filename=kayit-yenilemeler.xlsx",
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("Error exporting renewals:", error)
    return NextResponse.json(
      { error: "Dışa aktarılamadı. Lütfen tekrar deneyin." },
      { status: 500 },
    )
  }
}
