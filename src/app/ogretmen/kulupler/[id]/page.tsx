"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatClubGradeLevels } from "@/lib/club-grade-levels"
import { staffAuthHeaders } from "@/lib/permissions/client"

type Student = {
  id: string
  firstName: string
  lastName: string
  grade: string
}

type Club = {
  id: string
  name: string
  description: string | null
  capacity: number
  gradeLevels: number[]
  selections: Array<{ id: string; student: Student }>
}

/** Öğretmen: kendi kulübünün üyelerini görür; ekleme/çıkarma yalnızca okul yönetimindedir. */
export default function OgretmenKulupDetailPage() {
  const params = useParams()
  const clubId = String(params?.id || "")
  const [club, setClub] = useState<Club | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    if (!clubId) return
    setLoading(true)
    setError("")
    try {
      const [clubRes, mineRes] = await Promise.all([
        fetch(`/api/clubs/${clubId}`, { cache: "no-store" }),
        fetch("/api/clubs/instructor", { headers: staffAuthHeaders(), cache: "no-store" }),
      ])
      if (!clubRes.ok) throw new Error("Kulüp bulunamadı")
      const clubData = await clubRes.json()
      const mine = mineRes.ok ? await mineRes.json() : { clubs: [] }
      const allowed = (mine.clubs || []).some((c: { id: string }) => c.id === clubId)
      if (!allowed) {
        setError("Bu kulüp size atanmamış")
        setClub(null)
        return
      }
      setClub(clubData)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yüklenemedi")
      setClub(null)
    } finally {
      setLoading(false)
    }
  }, [clubId])

  useEffect(() => {
    void load()
  }, [load])

  const members = useMemo(
    () =>
      [...(club?.selections ?? [])].sort((a, b) =>
        `${a.student.firstName} ${a.student.lastName}`.localeCompare(
          `${b.student.firstName} ${b.student.lastName}`,
          "tr"
        )
      ),
    [club]
  )

  if (loading) {
    return (
      <div className="flex justify-center py-20 text-gray-500 gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        Yükleniyor...
      </div>
    )
  }

  if (error || !club) {
    return (
      <div className="p-6 space-y-3">
        <Link href="/ogretmen/kulupler">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Geri
          </Button>
        </Link>
        <p className="text-red-600">{error || "Kulüp bulunamadı"}</p>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div>
        <Link href="/ogretmen/kulupler">
          <Button variant="outline" size="sm" className="mb-2">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Kulüplerim
          </Button>
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">{club.name}</h1>
        <p className="text-sm text-gray-600 mt-1">
          {club.selections.length}/{club.capacity} · {formatClubGradeLevels(club.gradeLevels)}
        </p>
        <p className="text-xs text-gray-500 mt-2">
          Kulübe öğrenci ekleme ve çıkarma işlemlerini okul yönetimi yapar.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Kulüp üyeleri</CardTitle>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <p className="text-sm text-gray-500">Henüz üye yok.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {members.map((sel) => (
                <div key={sel.id} className="rounded-lg border px-3 py-2">
                  <p className="font-medium text-sm">
                    {sel.student.firstName} {sel.student.lastName}
                  </p>
                  <p className="text-xs text-gray-500">{sel.student.grade}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
