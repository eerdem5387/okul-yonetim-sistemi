import { NextRequest, NextResponse } from "next/server"
import { requireStudentDashboardReader } from "@/lib/auth/api-guard"
import { loadStudentExamInsights } from "@/lib/exams/student-insights"

/**
 * GET /api/students/[id]/exam-insights
 * Yayınlanmış sınav sonuçları + sınav/ders ortalamaları + kazanım başarısı (Öğrenci Panosu ve veli ekranı).
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id: studentId } = await context.params
  const auth = await requireStudentDashboardReader(request, studentId)
  if (!auth.ok) return auth.response
  try {
    return NextResponse.json(await loadStudentExamInsights(studentId))
  } catch (error) {
    console.error("exam-insights:", error)
    return NextResponse.json({ error: "Sınav sonuçları alınamadı" }, { status: 500 })
  }
}
