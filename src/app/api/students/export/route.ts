import { isoDateTR } from "@/lib/dates"
import { NextRequest, NextResponse } from "next/server"
import { requireStaffAccess } from "@/lib/auth/api-guard"
import { prisma } from "@/lib/prisma"
import type { Student } from "@prisma/client"

export async function GET(request: NextRequest) {
    const auth = await requireStaffAccess(request, { module: "students", action: "export" })
    if (!auth.ok) return auth.response
    try {
        const students: Student[] = await prisma.student.findMany({ orderBy: { createdAt: "desc" } })

        // Dynamic import to keep edge/server compatibility
        const XLSX = await import("xlsx")

        const rows = students.map((s) => ({
            "Ad": s.firstName,
            "Soyad": s.lastName,
            "TC": s.tcNumber,
            "Doğum Tarihi": isoDateTR(s.birthDate),
            "Sınıf": s.grade,
            "Öğrenci Adres": s.address,
            "Anne Ad Soyad": s.motherName || "",
            "Anne TC": s.motherTc || "",
            "Anne Telefon": s.motherPhone || "",
            "Anne Adres": s.motherAddress || "",
            "Anne Meslek": s.motherOccupation || "",
            "Baba Ad Soyad": s.fatherName || "",
            "Baba TC": s.fatherTc || "",
            "Baba Telefon": s.fatherPhone || "",
            "Baba Adres": s.fatherAddress || "",
            "Baba Meslek": s.fatherOccupation || "",
            "Oluşturma": s.createdAt.toISOString(),
            "Güncelleme": s.updatedAt.toISOString(),
        }))

        const wb = XLSX.utils.book_new()
        const ws = XLSX.utils.json_to_sheet(rows)
        XLSX.utils.book_append_sheet(wb, ws, "Öğrenciler")
        const wbout: Uint8Array = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as unknown as Uint8Array

        return new NextResponse(Buffer.from(wbout), {
            headers: {
                "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "Content-Disposition": "attachment; filename=ogrenciler.xlsx",
                "Cache-Control": "no-store",
            },
        })
    } catch (error) {
        console.error("Error exporting students:", error)
        return NextResponse.json({ error: "Dışa aktarılamadı. Lütfen tekrar deneyin." }, { status: 500 })
    }
}


