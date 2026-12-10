"use client"

import { Suspense, useCallback } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { GraduationCap } from "lucide-react"
import { StudentPicker } from "@/components/student-dashboard/student-picker"
import { StudentDashboard, StudentDetailLink } from "@/components/student-dashboard/student-dashboard"
import { EmptyState } from "@/components/student-dashboard/primitives"

/**
 * Öğrenci Panosu — erişim "Öğrenci Panosu" yetkisiyle (yetkilendirme ekranı; layout ve API kontrol eder).
 * Seçili öğrenci URL'de (?studentId=) tutulur: geri tuşu ve bağlantı paylaşımı çalışır.
 */
function OgrenciPanosu() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const studentId = params.get("studentId")

  const select = useCallback(
    (id: string) => router.push(`${pathname}?studentId=${encodeURIComponent(id)}`, { scroll: false }),
    [router, pathname]
  )

  return (
    <div className="min-h-full bg-slate-50">
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Öğrenci Panosu</h1>
            <p className="mt-1 text-sm text-slate-500">Sınav, yoklama, ödev ve görüşler tek ekranda.</p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <StudentPicker selectedId={studentId} onSelect={(s) => select(s.id)} />
        </div>

        {studentId ? (
          <StudentDashboard key={studentId} studentId={studentId} headerAction={<StudentDetailLink studentId={studentId} />} />
        ) : (
          <EmptyState icon={<GraduationCap className="h-10 w-10" />} title="Bir öğrenci seçin">
            Adıyla arayın ya da şube seçip listeden öğrenciyi açın.
          </EmptyState>
        )}
      </div>
    </div>
  )
}

export default function OgrenciDashboardPage() {
  return (
    <Suspense fallback={null}>
      <OgrenciPanosu />
    </Suspense>
  )
}
