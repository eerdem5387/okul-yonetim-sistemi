import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { readBearerToken, verifySessionToken } from "@/lib/auth/session-token"
import { resolveStaffActor, type StaffActor } from "@/lib/hr/actor"
import { getParentStudentIds } from "@/lib/auth/parent-students"
import {
  getEffectivePermissionKeys,
  isSuperAdmin,
  permissionKey,
  type PermissionAction,
} from "@/lib/permissions"

/**
 * API route'ları için ortak kimlik / yetki kontrolleri.
 *
 * Kurallar bilerek arayüzdeki sayfa erişimiyle aynı tutuldu (bkz. `src/app/layout.tsx`):
 * ana menüyü kullanan personel rolleri (admin, müdür, öğrenci işleri, rehberlik) yetki satırı
 * olmasa da bu sayfaları açabiliyor; öğretmenler ise yalnızca kendilerine verilen modül
 * yetkisiyle. Böylece kontroller eklenirken bugün işini yapabilen kimsenin erişimi kesilmez.
 */

export type GuardResult<T> = { ok: true; value: T } | { ok: false; response: NextResponse }

export function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    { error: "Oturum bulunamadı veya süresi doldu. Lütfen tekrar giriş yapın." },
    { status: 401 }
  )
}

export function forbiddenResponse(message = "Bu işlem için yetkiniz yok."): NextResponse {
  return NextResponse.json({ error: message }, { status: 403 })
}

/** Girişte atanan (imzalı token'daki) ana menü rolleri — layout.tsx `MAIN_SIDEBAR_STAFF_ROLES` ile aynı. */
const MAIN_MENU_STAFF_ROLES = new Set(["admin", "principal", "student_affairs", "counselor", "head_counselor"])

function loginRoleOf(request: NextRequest): string | null {
  return verifySessionToken(readBearerToken(request), "staff")?.role ?? null
}

/** Geçerli bir personel oturumu ister (aktif personel). */
export async function requireStaff(request: NextRequest): Promise<GuardResult<StaffActor>> {
  const actor = await resolveStaffActor(request)
  if (!actor) return { ok: false, response: unauthorizedResponse() }
  return { ok: true, value: actor }
}

export type PermissionRequirement = { module: string; action: PermissionAction }

/**
 * Personel oturumu + modül işlemi ister. Şunlardan biri yeterli:
 *  - sistem yöneticisi,
 *  - ana menü personel rolü (arayüzde bu sayfalar zaten bu rollere açık),
 *  - verilen gereksinimlerden herhangi birine ait etkin yetki.
 */
export async function requireStaffAccess(
  request: NextRequest,
  ...requirements: PermissionRequirement[]
): Promise<GuardResult<StaffActor>> {
  const actor = await resolveStaffActor(request)
  if (!actor) return { ok: false, response: unauthorizedResponse() }
  if (isSuperAdmin(actor.department, actor.staffId)) return { ok: true, value: actor }

  const role = loginRoleOf(request)
  if (role && MAIN_MENU_STAFF_ROLES.has(role)) return { ok: true, value: actor }

  if (requirements.length > 0) {
    const keys = new Set(await getEffectivePermissionKeys(actor.staffId, actor.department))
    if (requirements.some((r) => keys.has(permissionKey(r.module, r.action)))) {
      return { ok: true, value: actor }
    }
  }
  return { ok: false, response: forbiddenResponse() }
}

/** Yalnızca sistem yöneticisi (eski `x-user-role: admin` kontrolünün sunucu tarafı karşılığı). */
export function isSystemAdmin(actor: StaffActor): boolean {
  return isSuperAdmin(actor.department, actor.staffId)
}

export interface ParentSession {
  parentId: string
  studentIds: Set<string>
}

/** İmzalı veli token'ından aktif veli hesabını ve bağlı öğrencilerini çözer. */
export async function resolveParentSession(request: NextRequest): Promise<ParentSession | null> {
  const verified = verifySessionToken(readBearerToken(request), "parent")
  if (!verified) return null
  const parent = await prisma.parent.findUnique({
    where: { id: verified.subjectId },
    select: { id: true, isActive: true, studentTcNumber: true, students: { select: { studentId: true } } },
  })
  if (!parent || !parent.isActive) return null
  return { parentId: parent.id, studentIds: new Set(await getParentStudentIds(parent)) }
}

/**
 * Bir öğrencinin verisini okuma: herhangi bir aktif personel veya o öğrenciye bağlı veli.
 * (Öğrenci panosu / yayınlanmış sınav sonuçları hem personel hem veli ekranlarında kullanılıyor.)
 */
export async function requireStudentReader(
  request: NextRequest,
  studentId: string
): Promise<GuardResult<{ kind: "staff"; actor: StaffActor } | { kind: "parent"; parent: ParentSession }>> {
  const token = readBearerToken(request)
  if (!token) return { ok: false, response: unauthorizedResponse() }

  const actor = await resolveStaffActor(request)
  if (actor) return { ok: true, value: { kind: "staff", actor } }

  const parent = await resolveParentSession(request)
  if (!parent) return { ok: false, response: unauthorizedResponse() }
  if (!parent.studentIds.has(studentId)) {
    return { ok: false, response: forbiddenResponse("Bu öğrencinin bilgilerine erişiminiz yok.") }
  }
  return { ok: true, value: { kind: "parent", parent } }
}

/**
 * Personel ya da veli oturumu ister. `studentId` verilirse veli yalnızca kendi öğrencisi için geçer.
 * (Veli ekranlarının da kullandığı ödev / görüş listeleri için.)
 */
export async function requireStaffOrParent(
  request: NextRequest,
  studentId?: string | null
): Promise<GuardResult<{ kind: "staff"; actor: StaffActor } | { kind: "parent"; parent: ParentSession }>> {
  const actor = await resolveStaffActor(request)
  if (actor) return { ok: true, value: { kind: "staff", actor } }
  const parent = await resolveParentSession(request)
  if (!parent) return { ok: false, response: unauthorizedResponse() }
  if (!studentId || !parent.studentIds.has(studentId)) {
    return { ok: false, response: forbiddenResponse("Bu öğrencinin bilgilerine erişiminiz yok.") }
  }
  return { ok: true, value: { kind: "parent", parent } }
}

/** Personel ya da IB izleyici oturumu ister (IB izleyici paneli). */
export async function requireStaffOrIbViewer(request: NextRequest): Promise<GuardResult<true>> {
  const actor = await resolveStaffActor(request)
  if (actor) return { ok: true, value: true }
  const { requireIbViewerFromRequest } = await import("@/lib/ib-viewer-auth")
  const viewer = await requireIbViewerFromRequest(request)
  if (viewer) return { ok: true, value: true }
  return { ok: false, response: unauthorizedResponse() }
}

async function canReadStudentDashboard(actor: StaffActor): Promise<boolean> {
  if (isSuperAdmin(actor.department, actor.staffId)) return true
  const keys = new Set(await getEffectivePermissionKeys(actor.staffId, actor.department))
  return keys.has(permissionKey("student_dashboard", "view")) || keys.has(permissionKey("students", "view"))
}

/** Öğrenci Panosu'nda öğrenci arama/listeleme: yalnızca pano veya öğrenci yönetimi yetkisi olan personel. */
export async function requireStudentDashboardStaff(request: NextRequest): Promise<GuardResult<StaffActor>> {
  const actor = await resolveStaffActor(request)
  if (!actor) return { ok: false, response: unauthorizedResponse() }
  if (!(await canReadStudentDashboard(actor))) {
    return { ok: false, response: forbiddenResponse("Öğrenci Panosu için yetkiniz yok.") }
  }
  return { ok: true, value: actor }
}

/**
 * Öğrenci Panosu verisi: o öğrenciye bağlı veli, ya da "Öğrenci Panosu" (student_dashboard.view)
 * veya "Öğrenci Yönetimi" (students.view) yetkisi olan personel. Ana menü rolü tek başına yetmez:
 * pano yetkilendirme ekranından kişi bazında açılıp kapatılır.
 */
export async function requireStudentDashboardReader(
  request: NextRequest,
  studentId: string
): Promise<GuardResult<{ kind: "staff"; actor: StaffActor } | { kind: "parent"; parent: ParentSession }>> {
  const token = readBearerToken(request)
  if (!token) return { ok: false, response: unauthorizedResponse() }

  const actor = await resolveStaffActor(request)
  if (actor) {
    if (await canReadStudentDashboard(actor)) return { ok: true, value: { kind: "staff", actor } }
    return { ok: false, response: forbiddenResponse("Öğrenci Panosu için yetkiniz yok.") }
  }

  const parent = await resolveParentSession(request)
  if (!parent) return { ok: false, response: unauthorizedResponse() }
  if (!parent.studentIds.has(studentId)) {
    return { ok: false, response: forbiddenResponse("Bu öğrencinin bilgilerine erişiminiz yok.") }
  }
  return { ok: true, value: { kind: "parent", parent } }
}
