"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import type { LeaveStatus } from "@prisma/client"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { LeaveApprovalRow, type LeaveItem } from "@/components/hr/LeaveApprovalRow"
import { LeaveMonthCalendar } from "@/components/hr/LeaveMonthCalendar"
import { getAuthHeaders, canManageLeavesClient } from "@/components/hr/hr-utils"

export default function HrLeavesPage() {
  const router = useRouter()
  const [authChecked, setAuthChecked] = useState(false)
  const [leaves, setLeaves] = useState<LeaveItem[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<LeaveStatus | "ALL">("PENDING")

  useEffect(() => {
    if (typeof window === "undefined") return
    if (!canManageLeavesClient()) {
      router.replace("/personel")
      return
    }
    setAuthChecked(true)
  }, [router])

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/hr/leaves", { headers: getAuthHeaders(), cache: "no-store" })
      if (!res.ok) throw new Error()
      const data = await res.json()
      setLeaves(data.leaves || [])
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!authChecked) return
    void load()
  }, [authChecked, load])

  const calendarItems = useMemo(
    () =>
      leaves.map((l) => ({
        id: l.id,
        type: l.type,
        status: l.status as LeaveStatus,
        startDate: l.startDate,
        endDate: l.endDate,
        staffLabel: `${l.staff.firstName} ${l.staff.lastName}`,
      })),
    [leaves]
  )

  const count = (s: LeaveStatus) => leaves.filter((l) => l.status === s).length
  const shown = tab === "ALL" ? leaves : leaves.filter((l) => l.status === tab)

  if (!authChecked) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
      </div>
    )
  }

  return (
    <div className="space-y-4 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">İzin Yönetimi</h1>
        <p className="text-sm text-gray-600">
          Personel izin taleplerini onaylayın veya reddedin.
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="space-y-4">
        <TabsList>
          <TabsTrigger value="PENDING">Bekleyen ({count("PENDING")})</TabsTrigger>
          <TabsTrigger value="APPROVED">Onaylanan ({count("APPROVED")})</TabsTrigger>
          <TabsTrigger value="REJECTED">Reddedilen ({count("REJECTED")})</TabsTrigger>
          <TabsTrigger value="ALL">Tümü</TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="space-y-4">
          {tab === "ALL" ? <LeaveMonthCalendar items={calendarItems} height={500} /> : null}
          {failed ? (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
              İzinler yüklenemedi. Sayfayı yenileyip tekrar deneyin.
            </p>
          ) : (
            <ListSection loading={loading} leaves={shown} onChanged={load} />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ListSection({
  loading,
  leaves,
  onChanged,
}: {
  loading: boolean
  leaves: LeaveItem[]
  onChanged: () => void
}) {
  if (loading) {
    return (
      <div className="flex h-32 items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
      </div>
    )
  }
  if (leaves.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 px-4 py-10 text-center text-sm text-gray-500">
        Kayıt yok.
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {leaves.map((l) => (
        <LeaveApprovalRow key={l.id} leave={l} isAdmin onChanged={onChanged} />
      ))}
    </div>
  )
}
