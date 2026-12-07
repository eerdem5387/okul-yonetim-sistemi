import type { NextRequest } from "next/server"
import type { StaffDepartment } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { resolveStaffActor, type StaffActor } from "@/lib/hr/actor"
import {
  ADMIN_ONLY_PERMISSION_MODULE_ID,
  PERMISSION_MODULES,
  permissionKey,
  type PermissionAction,
} from "./constants"
import { implyViewKeys } from "./access"
import { isPrimarySystemAdminStaffId } from "./system-admin"
import { DEFAULT_DEPARTMENT_PERMISSIONS } from "./defaults"

export { PERMISSION_MODULES, PERMISSION_ACTIONS, PERMISSION_ACTION_LABELS } from "./constants"
export type { PermissionModuleDef, PermissionAction } from "./constants"
export {
  permissionKey,
  parsePermissionKey,
  legacyFlagsToPermissionKeys,
  ADMIN_ONLY_PERMISSION_MODULE_ID,
  ACTIVITY_STAFF_STATS_MODULE_ID,
  editablePermissionModules,
  fullPermissionKeysForModule,
} from "./constants"
export { departmentDefaultKeys } from "./defaults"

const SUPER_ADMIN_DEPT: StaffDepartment = "SUPER_ADMIN"

/** Üst modül yetkisi alt modülü de kapsar: Ayarlar → Akademik Takvim */
const IMPLIED_BY: Record<string, string> = { academic_calendar: "settings" }

const LEGACY_GEZI_ACTIONS: PermissionAction[] = ["view", "create", "edit", "delete", "export"]
const LEGACY_IB_ACTIONS: PermissionAction[] = ["view", "create", "edit", "delete", "export", "approve"]

export function isSuperAdmin(department: StaffDepartment, staffId?: string): boolean {
  if (staffId && isPrimarySystemAdminStaffId(staffId)) return true
  return department === SUPER_ADMIN_DEPT
}

export async function getStaffPermissionMap(staffId: string): Promise<Map<string, boolean>> {
  const rows = await prisma.staffPermission.findMany({
    where: { staffId },
    select: { module: true, action: true, granted: true },
  })
  const map = new Map<string, boolean>()
  for (const r of rows) {
    map.set(permissionKey(r.module, r.action), r.granted)
  }
  return map
}

function departmentFallbackAllows(
  department: StaffDepartment,
  module: string,
  action: PermissionAction
): boolean {
  const list = DEFAULT_DEPARTMENT_PERMISSIONS[department]
  if (!list) return false
  return list.some((p) => p.module === module && p.action === action)
}

function stripNonSuperAdminKeys(keys: Set<string>): void {
  for (const k of [...keys]) {
    if (k.startsWith(`${ADMIN_ONLY_PERMISSION_MODULE_ID}.`)) keys.delete(k)
  }
}

export async function hasPermission(
  staffId: string,
  department: StaffDepartment,
  module: string,
  action: PermissionAction
): Promise<boolean> {
  if (isSuperAdmin(department, staffId)) return true

  // Yetkilendirme: yalnızca süper yönetici (StaffPermission ile devredilemez)
  if (module === ADMIN_ONLY_PERMISSION_MODULE_ID) return false

  const parent = IMPLIED_BY[module]
  if (parent && (await hasPermission(staffId, department, parent, action))) return true

  const key = permissionKey(module, action)
  const map = await getStaffPermissionMap(staffId)
  if (map.has(key)) return map.get(key) === true
  if (action === "view") {
    for (const [existingKey, granted] of map) {
      if (granted && existingKey.startsWith(`${module}.`)) return true
    }
  }

  if (departmentFallbackAllows(department, module, action)) return true

  // Eski boolean bayraklar (Gezi / IB) — yalnızca öğretmenlerde
  if (department === "OGRETMEN" && (module === "gezi" || module === "activity_events")) {
    const staff = await prisma.staff.findUnique({
      where: { id: staffId },
      select: { hasGeziAccess: true, hasIbAccess: true },
    })
    if (module === "gezi" && staff?.hasGeziAccess) return true
    if (module === "activity_events" && staff?.hasIbAccess) return true
  }

  // Tüm aktif personel: iç haberleşme menüsü / görüntüleme
  // (resmi gönderim — messaging.create — ayrıca grant ister)
  return module === "messaging" && action === "view"
}

export async function getEffectivePermissionKeys(
  staffId: string,
  department: StaffDepartment
): Promise<string[]> {
  if (isSuperAdmin(department, staffId)) {
    return PERMISSION_MODULES.flatMap((m) => m.actions.map((a) => permissionKey(m.id, a)))
  }

  const keys = new Set<string>()
  const map = await getStaffPermissionMap(staffId)
  for (const [k, granted] of map) {
    if (granted && !k.startsWith(`${ADMIN_ONLY_PERMISSION_MODULE_ID}.`)) keys.add(k)
  }

  for (const p of DEFAULT_DEPARTMENT_PERMISSIONS[department] ?? []) {
    const k = permissionKey(p.module, p.action)
    if (map.get(k) !== false) keys.add(k)
  }

  if (department === "OGRETMEN") {
    const staff = await prisma.staff.findUnique({
      where: { id: staffId },
      select: { hasGeziAccess: true, hasIbAccess: true },
    })
    // Eski bayraklar da açıkça kapatılmış (granted=false) yetkiyi geri açmaz
    const addUnlessRevoked = (k: string) => {
      if (map.get(k) !== false) keys.add(k)
    }
    if (staff?.hasGeziAccess) LEGACY_GEZI_ACTIONS.forEach((a) => addUnlessRevoked(permissionKey("gezi", a)))
    if (staff?.hasIbAccess) LEGACY_IB_ACTIONS.forEach((a) => addUnlessRevoked(permissionKey("activity_events", a)))
  }

  // İç haberleşme her personelde görünür; gönderim (messaging.create) yalnızca native/grant
  keys.add(permissionKey("messaging", "view"))

  for (const [child, parent] of Object.entries(IMPLIED_BY)) {
    for (const k of [...keys]) {
      if (k.startsWith(`${parent}.`)) keys.add(`${child}.${k.slice(parent.length + 1)}`)
    }
  }

  implyViewKeys(keys)
  stripNonSuperAdminKeys(keys)
  return Array.from(keys)
}

export async function assertPermission(
  actor: StaffActor | null,
  module: string,
  action: PermissionAction
): Promise<boolean> {
  if (!actor) return false
  return hasPermission(actor.staffId, actor.department, module, action)
}

export async function requireSuperAdmin(request: NextRequest): Promise<StaffActor | null> {
  const actor = await resolveStaffActor(request)
  if (!actor || !isSuperAdmin(actor.department, actor.staffId)) return null
  return actor
}

export async function resolveActorWithPermission(
  request: NextRequest,
  module: string,
  action: PermissionAction
): Promise<StaffActor | null> {
  const actor = await resolveStaffActor(request)
  if (!actor) return null
  if (isSuperAdmin(actor.department, actor.staffId)) return actor
  const ok = await assertPermission(actor, module, action)
  return ok ? actor : null
}
