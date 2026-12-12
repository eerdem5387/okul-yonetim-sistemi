"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"

export type VeliStudent = {
  id: string
  firstName: string
  lastName: string
  grade?: string | null
  tcNumber?: string | null
  class?: { id: string; name: string } | null
}

const CHANGE_EVENT = "veli-student-change"

/** Aynı sayfa açılışında öğrenci listesi bir kez istenir (menü ve sayfa birlikte kullanır). */
let studentsPromise: Promise<VeliStudent[]> | null = null

function loadStudents(): Promise<VeliStudent[]> {
  if (!studentsPromise) {
    studentsPromise = fetch("/api/parents/my-students", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Öğrenci listesi alınamadı")
        const data = await res.json()
        return Array.isArray(data.students) ? (data.students as VeliStudent[]) : []
      })
      .catch((e) => {
        studentsPromise = null
        throw e
      })
  }
  return studentsPromise
}

/** Çıkışta önbelleği temizlemek için */
export function resetVeliStudents() {
  studentsPromise = null
}

/**
 * Veli ekranlarında seçili öğrenci (mobil uygulamadaki ActiveStudentContext karşılığı).
 * Seçim `localStorage.student_id` içinde tutulur; değişince açık olan tüm bileşenler güncellenir.
 */
export function useVeliStudent() {
  const router = useRouter()
  const [students, setStudents] = useState<VeliStudent[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    if (typeof window === "undefined") return
    if (localStorage.getItem("auth_role") !== "parent" || !localStorage.getItem("parent_id")) {
      router.replace("/veli-login")
      return
    }
    setActiveId(localStorage.getItem("student_id"))

    let cancelled = false
    loadStudents()
      .then((list) => {
        if (cancelled) return
        setStudents(list)
        const saved = localStorage.getItem("student_id")
        const valid = list.find((s) => s.id === saved) ?? list[0]
        if (valid && valid.id !== saved) {
          localStorage.setItem("student_id", valid.id)
          localStorage.setItem("student_name", `${valid.firstName} ${valid.lastName}`)
        }
        setActiveId(valid?.id ?? saved ?? null)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Öğrenci listesi alınamadı")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    const onChange = () => setActiveId(localStorage.getItem("student_id"))
    window.addEventListener(CHANGE_EVENT, onChange)
    return () => {
      cancelled = true
      window.removeEventListener(CHANGE_EVENT, onChange)
    }
  }, [router])

  const setActive = useCallback(
    (id: string) => {
      const s = students.find((x) => x.id === id)
      if (!s) return
      localStorage.setItem("student_id", s.id)
      localStorage.setItem("student_name", `${s.firstName} ${s.lastName}`)
      window.dispatchEvent(new Event(CHANGE_EVENT))
    },
    [students]
  )

  const active = students.find((s) => s.id === activeId) ?? null
  return { students, activeId, active, setActive, loading, error }
}
