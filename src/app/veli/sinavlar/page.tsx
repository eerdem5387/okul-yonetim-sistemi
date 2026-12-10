"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { FileText } from "lucide-react"
import { ExamInsightsPanel } from "@/components/student-dashboard/exam-insights-panel"

/** Veli: çocuğunun yayınlanmış deneme sonuçları (grafikler, ders analizi, kazanımlar). */
export default function VeliSinavlarPage() {
  const router = useRouter()
  const [studentId, setStudentId] = useState<string | null>(null)
  const [studentName, setStudentName] = useState("")

  useEffect(() => {
    const role = localStorage.getItem("auth_role")
    const savedStudentId = localStorage.getItem("student_id")
    if (role !== "parent" || !savedStudentId) {
      router.push("/veli-login")
      return
    }
    setStudentName(localStorage.getItem("student_name") || "Öğrenci")
    setStudentId(savedStudentId)
  }, [router])

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-slate-900">
            <FileText className="h-7 w-7 text-green-600" />
            {studentName} · Deneme sonuçları
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Yayınlanan denemelerde netler, sınav ortalamasıyla karşılaştırma ve geliştirilecek konular.
          </p>
        </div>
        {studentId && <ExamInsightsPanel studentId={studentId} />}
      </div>
    </div>
  )
}
