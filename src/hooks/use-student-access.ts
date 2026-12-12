"use client"

import { useEffect, useState } from "react"
import { checkNavPermission, useStaffPermissions } from "@/hooks/use-staff-permissions"

export type StudentAccess = {
  /** Öğrenci listesi, profil, kayıt ve yönetim işlemleri (Öğrenci Yönetimi yetkisi) */
  canManage: boolean
  /** Profil düzenleme */
  canEdit: boolean
  /** Sınav, yoklama, ödev, görüş ve faaliyet sekmeleri (Öğrenci Panosu ya da Öğrenci Yönetimi yetkisi) */
  canViewDashboard: boolean
  /** Öğrencinin kayıtlarındaki değişiklik geçmişi (İşlem Geçmişi yetkisi) */
  canViewHistory: boolean
}

/** Rol menüsünde Öğrenci Yönetimi'ni zaten gören roller (yetki filtresi yoksa varsayılan). */
const MANAGE_ROLES = ["admin", "principal", "student_affairs"]
const DASHBOARD_ROLES = ["admin", "principal", "student_affairs", "counselor", "head_counselor"]

/**
 * Öğrenciler ekranının yetki özeti: yükleniyorken null.
 * Sunucu aynı kuralları API'de ayrıca uygular; bu yalnızca neyin gösterileceğini belirler.
 */
export function useStudentAccess(): StudentAccess | null {
  const permState = useStaffPermissions()
  const [role, setRole] = useState<string | null>(null)
  useEffect(() => {
    setRole(localStorage.getItem("auth_role") ?? "")
  }, [])

  if (!permState.done || role === null) return null

  const canManage = checkNavPermission(permState, "students", "view", MANAGE_ROLES.includes(role))
  const canEdit = checkNavPermission(permState, "students", "edit", MANAGE_ROLES.includes(role))
  const canViewDashboard =
    canManage || checkNavPermission(permState, "student_dashboard", "view", DASHBOARD_ROLES.includes(role))
  const canViewHistory = checkNavPermission(permState, "audit_log", "view", false)
  return { canManage, canEdit, canViewDashboard, canViewHistory }
}
