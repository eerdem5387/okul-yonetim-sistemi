"use client"

import { useCallback, useEffect, useState } from "react"
import { CalendarDays, Clock, GraduationCap, Loader2, TrendingUp, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { GradeStatCard } from "@/components/registration/GradeStatCard"
import { RenewalGradeExplainer } from "@/components/registration/RenewalGradeExplainer"
import { gradeLevelLabel } from "@/lib/student-grade-level"
import type { NotRenewedStudentBrief } from "@/lib/enrolled-grade-counts"

type Stats = {
  total: number
  today: number
  thisWeek: number
  thisMonth: number
  academicYearStats?: Record<string, number>
  sinifBreakdown?: Record<
    string,
    {
      mevcut: number
      newRegistration: number
      renewed: number
      notRenewed: number
      percent: number
      notRenewedStudents?: NotRenewedStudentBrief[]
    }
  >
}

const GRADES = [5, 6, 7, 8, 9, 10, 11, 12].map(gradeLevelLabel)

const TILES = [
  { key: "total", label: "Toplam", icon: Users, color: "from-blue-600 to-indigo-600" },
  { key: "today", label: "Bugün", icon: Clock, color: "from-green-600 to-emerald-600" },
  { key: "thisWeek", label: "Bu Hafta", icon: TrendingUp, color: "from-orange-600 to-amber-600" },
  { key: "thisMonth", label: "Bu Ay", icon: TrendingUp, color: "from-purple-600 to-pink-600" },
] as const

async function loadStats(url: string): Promise<Stats> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(url)
  return res.json()
}

function Summary({ title, stats }: { title: string; stats: Stats }) {
  const years = Object.entries(stats.academicYearStats ?? {}).sort(([a], [b]) => b.localeCompare(a, "tr"))
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-gray-900">{title}</h2>
      <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
        {TILES.map(({ key, label, icon: Icon, color }) => (
          <div key={key} className={`flex items-center justify-between rounded-xl bg-gradient-to-br p-4 text-white shadow-lg sm:p-6 ${color}`}>
            <div>
              <p className="text-xs font-medium text-white/80 sm:text-sm">{label}</p>
              <p className="text-2xl font-bold tabular-nums sm:text-3xl">{stats[key] ?? 0}</p>
            </div>
            <Icon className="h-7 w-7 text-white/70 sm:h-9 sm:w-9" />
          </div>
        ))}
      </div>
      {years.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
          <CalendarDays className="h-4 w-4 text-gray-400" aria-hidden />
          {years.map(([year, count]) => (
            <span key={year}>
              {year}: <strong className="text-gray-900">{count}</strong> öğrenci
            </span>
          ))}
        </p>
      )}
    </section>
  )
}

/** Yeni Kayıt ve Kayıt Yenileme ekranlarından ayrılan sayılar */
export default function RegistrationStatsPage() {
  const [data, setData] = useState<{ renewal: Stats; newReg: Stats } | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const [renewal, newReg] = await Promise.all([loadStats("/api/renewals/stats"), loadStats("/api/new-registrations/stats")])
      setData({ renewal, newReg })
    } catch (error) {
      console.error("Kayıt istatistikleri alınamadı:", error)
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="p-3 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">Kayıt İstatistikleri</h1>
      <p className="mt-2 text-sm text-gray-600 sm:text-base">Kayıt yenileme ve yeni kayıt sayıları</p>

      {failed ? (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="font-medium text-red-800">Sayılar yüklenemedi.</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
            Tekrar dene
          </Button>
        </div>
      ) : !data ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" aria-label="Yükleniyor" />
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          <Summary title="Kayıt Yenileme" stats={data.renewal} />
          <Summary title="Yeni Kayıt" stats={data.newReg} />
          <Card className="border-0 shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <GraduationCap className="h-5 w-5 text-blue-600" />
                Sınıf Bazında Kayıtlar (mevcut sınıfa göre)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <RenewalGradeExplainer compact className="mb-3" />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 xl:grid-cols-8">
                {GRADES.map((grade) => {
                  const b = data.renewal.sinifBreakdown?.[grade]
                  return (
                    <GradeStatCard
                      key={grade}
                      gradeLabel={grade}
                      percent={b?.percent ?? 0}
                      breakdown={{
                        mevcut: b?.mevcut ?? 0,
                        newRegistration: b?.newRegistration ?? 0,
                        renewed: b?.renewed ?? 0,
                        notRenewed: b?.notRenewed ?? 0,
                        notRenewedStudents: b?.notRenewedStudents ?? [],
                      }}
                    />
                  )
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
