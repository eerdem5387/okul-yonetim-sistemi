"use client"

import { Loader2 } from "lucide-react"
import { useVeliStudent } from "@/components/veli/use-veli-student"
import { VeliPage } from "@/components/veli/veli-ui"
import { StudentEtutHistoryPanel } from "@/components/students/student-etut-history-panel"

/** Veli: çocuğunun geçmiş etüt kayıtları (hangi etütte hangi öğretmenle hangi konu işlendi). */
export default function VeliEtutlerPage() {
  const veli = useVeliStudent()
  const name = veli.active ? `${veli.active.firstName} ${veli.active.lastName}` : "Öğrenci"
  return (
    <VeliPage title="Etüt geçmişi" subtitle={`${name} · ÖÇG, kulüp ve deneme etütleri`} veli={veli} width="max-w-3xl">
      {veli.activeId ? (
        <StudentEtutHistoryPanel key={veli.activeId} studentId={veli.activeId} compactHeader />
      ) : veli.loading ? (
        <div className="flex justify-center gap-2 py-16 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Yükleniyor…
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-slate-500">Öğrenci bulunamadı</p>
      )}
    </VeliPage>
  )
}
