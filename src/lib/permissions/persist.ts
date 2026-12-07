import type { Prisma } from "@prisma/client"
import { implyViewKeys } from "./access"
import { ADMIN_ONLY_PERMISSION_MODULE_ID, permissionKey } from "./constants"
import { departmentDefaultKeys } from "./defaults"

export type PermissionEntryInput = {
  module: string
  action: string
  granted: boolean
}

export function normalizeGrantedEntries(
  entries: PermissionEntryInput[]
): Array<{ module: string; action: string; granted: true }> {
  if (!Array.isArray(entries)) return []
  const granted = entries
    .filter(
      (e) =>
        e?.granted === true &&
        e.module &&
        e.action &&
        String(e.module) !== ADMIN_ONLY_PERMISSION_MODULE_ID
    )
    .map((e) => ({
      module: String(e.module),
      action: String(e.action),
      granted: true as const,
    }))

  const keys = new Set(granted.map((e) => `${e.module}.${e.action}`))
  implyViewKeys(keys)
  return [...keys].map((key) => {
    const dot = key.indexOf(".")
    return {
      module: key.slice(0, dot),
      action: key.slice(dot + 1),
      granted: true as const,
    }
  })
}

/**
 * Kişinin yetkilerini ekrandaki işaretlere göre baştan yazar.
 * `entries` yalnızca işaretli kutuları taşır. Departman varsayılanı olup işareti
 * kaldırılan yetkiler granted=false olarak yazılır; yoksa varsayılan geri açılırdı.
 */
export async function replaceStaffPermissions(
  tx: Prisma.TransactionClient,
  staffId: string,
  entries: PermissionEntryInput[],
  department: string
): Promise<void> {
  await tx.staffPermission.deleteMany({ where: { staffId } })
  const granted = normalizeGrantedEntries(entries)
  const grantedKeys = new Set(granted.map((e) => permissionKey(e.module, e.action)))
  const toCreate: Array<{ staffId: string; module: string; action: string; granted: boolean }> =
    granted.map((e) => ({
      staffId,
      module: e.module,
      action: e.action,
      granted: true,
    }))
  for (const key of departmentDefaultKeys(department)) {
    if (grantedKeys.has(key)) continue
    const dot = key.indexOf(".")
    toCreate.push({ staffId, module: key.slice(0, dot), action: key.slice(dot + 1), granted: false })
  }
  if (toCreate.length > 0) {
    await tx.staffPermission.createMany({ data: toCreate })
  }
}
