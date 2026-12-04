"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter, useParams } from "next/navigation"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Award, FileDown, User } from "lucide-react"
import { DonutChart } from "@/components/ib-viewer/DonutChart"
import type { IbMainType } from "@/lib/ib-activity-types"
import { IB_MAIN_TYPE_LABELS } from "@/lib/ib-activity-types"
import {
  IB_VIEWER_LOGIN_PATH,
  IbViewerSessionExpiredError,
  getIbViewerToken,
  ibViewerFetch,
  readYearParam,
  yearQuery,
} from "@/lib/ib-viewer-client"

interface StudentDashboardData {
  student: {
    id: string
    firstName: string
    lastName: string
    fullName: string
    grade: string
  }
  totalParticipations: number
  allActivitiesCount: number
  participationPercent: number
  byMainType: Record<IbMainType, number>
  academicYear?: { id: string; name: string } | null
  academicYearScope?: "active" | "year" | "all"
}

export default function IBViewerStudentDashboardPage() {
  const router = useRouter()
  const params = useParams()
  const id = params?.id as string
  const [data, setData] = useState<StudentDashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<"not_found" | "failed" | null>(null)
  const [hasToken, setHasToken] = useState(false)
  const [yil, setYil] = useState<string | null>(null)
  const [pdfLoading, setPdfLoading] = useState<"tr" | "en" | null>(null)
  const [pdfError, setPdfError] = useState("")

  const goToLogin = useCallback(() => {
    router.replace(IB_VIEWER_LOGIN_PATH)
  }, [router])

  useEffect(() => {
    if (!getIbViewerToken()) {
      goToLogin()
      return
    }
    setHasToken(true)
    setYil(readYearParam())
  }, [goToLogin])

  useEffect(() => {
    if (!id || yil === null) return
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    const q = yearQuery(yil)
    ibViewerFetch(`/api/ib/student/${id}/dashboard${q ? `?${q}` : ""}`)
      .then(async (res) => {
        if (cancelled) return
        if (res.status === 404) {
          setData(null)
          setLoadError("not_found")
          return
        }
        if (!res.ok) throw new Error("Failed")
        setData(await res.json())
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof IbViewerSessionExpiredError) {
          goToLogin()
          return
        }
        setData(null)
        setLoadError("failed")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, yil, goToLogin])

  const handleBack = () => router.push(`/ib-viewer${yil ? `?yil=${encodeURIComponent(yil)}` : ""}`)

  const downloadPdf = async (lang: "tr" | "en") => {
    setPdfError("")
    setPdfLoading(lang)
    try {
      const params = new URLSearchParams({ lang })
      if (yil) params.set("academicYearId", yil)
      const res = await ibViewerFetch(`/api/ib/pdf/student/${id}?${params}`)
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error || "PDF oluşturulamadı")
      }
      const blob = await res.blob()
      const disposition = res.headers.get("Content-Disposition") ?? ""
      const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `ib-rapor-${lang}.pdf`
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      if (err instanceof IbViewerSessionExpiredError) {
        goToLogin()
        return
      }
      setPdfError(err instanceof Error ? err.message : "PDF oluşturulamadı")
    } finally {
      setPdfLoading(null)
    }
  }

  if (!hasToken) return null

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block h-10 w-10 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
          <p className="mt-4 text-gray-500">Yükleniyor...</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100 flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <p className="text-gray-600">
              {loadError === "not_found"
                ? "Öğrenci bulunamadı."
                : "Veriler yüklenemedi. Lütfen sayfayı yenileyin."}
            </p>
            <Button className="mt-4" onClick={handleBack}>
              Panele dön
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const total = data.totalParticipations
  const participationNote = data.participationPercent >= 80 ? "Çok iyi" : data.participationPercent >= 50 ? "İyi" : data.participationPercent >= 25 ? "Orta" : "Geliştirilmeli"

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100">
      <header className="border-b border-white/20 bg-white/70 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleBack}
            className="text-gray-600 hover:text-gray-900"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Panele dön
          </Button>
          <div className="flex items-center gap-2 text-gray-700">
            <Award className="h-5 w-5 text-indigo-600" />
            <span className="font-medium">IB Görüntüleme</span>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8">
        <Card className="overflow-hidden border-0 shadow-xl bg-white/80 backdrop-blur">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-indigo-100 flex items-center justify-center">
                  <User className="h-6 w-6 text-indigo-600" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-gray-900">
                    {data.student.fullName}
                  </h1>
                  <p className="text-sm text-gray-500">
                    {data.student.grade}
                    {" · "}
                    {yil === "all" || !data.academicYear ? "Tüm yıllar" : data.academicYear.name}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pdfLoading !== null || total === 0}
                  onClick={() => downloadPdf("tr")}
                >
                  <FileDown className="h-4 w-4 mr-2" />
                  {pdfLoading === "tr" ? "Hazırlanıyor..." : "PDF Rapor (TR)"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pdfLoading !== null || total === 0}
                  onClick={() => downloadPdf("en")}
                >
                  <FileDown className="h-4 w-4 mr-2" />
                  {pdfLoading === "en" ? "Preparing..." : "PDF Report (EN)"}
                </Button>
              </div>
            </div>
            {pdfError && (
              <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
                {pdfError}
              </p>
            )}
          </CardHeader>
          <CardContent className="space-y-8">
            <div className="grid sm:grid-cols-2 gap-6">
              <div className="rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 p-6 text-white">
                <p className="text-sm font-medium opacity-90">Katılım oranı</p>
                <p className="text-4xl font-bold mt-1">
                  %{data.participationPercent}
                </p>
                <p className="text-sm mt-2 opacity-90">
                  {data.totalParticipations} / {data.allActivitiesCount} onaylı faaliyet
                </p>
              </div>
              <div className="rounded-2xl bg-gray-100 border border-gray-200 p-6">
                <p className="text-sm font-medium text-gray-500">
                  Katılım notu (otomatik)
                </p>
                <p className="text-2xl font-bold text-gray-900 mt-1">
                  {participationNote}
                </p>
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-gray-700 mb-4">
                Faaliyet türüne göre dağılım
              </h2>
              <div className="flex justify-center py-4">
                <DonutChart data={data.byMainType} size={220} strokeWidth={28} />
              </div>
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(Object.keys(data.byMainType) as IbMainType[]).map((key) => (
                  <div
                    key={key}
                    className="rounded-xl border border-gray-200 bg-white p-3 text-center"
                  >
                    <p className="text-xs text-gray-500">
                      {IB_MAIN_TYPE_LABELS[key]}
                    </p>
                    <p className="text-lg font-bold text-gray-900">
                      {data.byMainType[key]}
                    </p>
                    <p className="text-xs text-gray-400">
                      {total
                        ? Math.round((data.byMainType[key] / total) * 100)
                        : 0}
                      %
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
