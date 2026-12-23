import { editablePermissionModules, permissionKey } from "./constants"

export type PermissionMatrixAction = {
  action: string
  key: string
  granted: boolean | null
  /** Departman varsayılanı (kayıt olmadan açık); işareti kaldırılırsa kapatılır */
  isDefault?: boolean
  /** Toplu modda: departmanın yalnızca bir kısmında açıksa o kişi sayısı */
  partial?: number
}

export type PermissionMatrixModule = {
  module: string
  label: string
  group: string
  actions: PermissionMatrixAction[]
}

/**
 * Yetki matrisi: açık kayıt varsa o değer; yoksa departman varsayılanıysa işaretli (true).
 * Böylece varsayılan yetkiler ekranda görünür ve işareti kaldırılarak kapatılabilir.
 */
export function buildPermissionMatrix(
  explicitRows: Array<{ module: string; action: string; granted: boolean }>,
  defaultKeys: ReadonlySet<string> = new Set()
): PermissionMatrixModule[] {
  const explicit = new Map<string, boolean>()
  for (const p of explicitRows) {
    explicit.set(permissionKey(p.module, p.action), p.granted)
  }

  return editablePermissionModules().map((mod) => ({
    module: mod.id,
    label: mod.label,
    group: mod.group,
    actions: mod.actions.map((action) => {
      const key = permissionKey(mod.id, action)
      const isDefault = defaultKeys.has(key)
      return {
        action,
        key,
        granted: explicit.has(key) ? explicit.get(key) === true : isDefault ? true : null,
        isDefault,
      }
    }),
  }))
}

export function emptyPermissionMatrix(defaultKeys?: ReadonlySet<string>): PermissionMatrixModule[] {
  return buildPermissionMatrix([], defaultKeys)
}

export function matrixToEntries(
  matrix: PermissionMatrixModule[]
): Array<{ module: string; action: string; granted: boolean }> {
  const entries: Array<{ module: string; action: string; granted: boolean }> = []
  for (const mod of matrix) {
    for (const act of mod.actions) {
      if (act.granted === true) {
        entries.push({ module: mod.module, action: act.action, granted: true })
      }
    }
  }
  return entries
}

/** Departmanın ortak durumu: herkeste açıksa true, bir kısmında açıksa `partial`, kimsede yoksa null. */
export function commonPermissionMatrix(matrices: PermissionMatrixModule[][]): PermissionMatrixModule[] {
  return emptyPermissionMatrix().map((mod, m) => ({
    ...mod,
    actions: mod.actions.map((act, a) => {
      const open = matrices.filter((x) => x[m].actions[a].granted === true).length
      if (open > 0 && open === matrices.length) return { ...act, granted: true }
      return open ? { ...act, partial: open } : act
    }),
  }))
}

export type PermissionChange = { module: string; action: string; granted: boolean }

/** Ekranda değiştirilen yetkiler */
export function matrixChanges(before: PermissionMatrixModule[], after: PermissionMatrixModule[]): PermissionChange[] {
  const old = new Map(before.flatMap((mod) => mod.actions.map((a) => [a.key, a.granted] as const)))
  return after.flatMap((mod) =>
    mod.actions.filter((a) => a.granted !== old.get(a.key)).map((a) => ({ module: mod.module, action: a.action, granted: a.granted === true }))
  )
}

/** Kişinin mevcut yetkilerine yalnızca değişiklikleri uygular; kalanlar aynen korunur. */
export function applyPermissionChanges(matrix: PermissionMatrixModule[], changes: PermissionChange[]): PermissionChange[] {
  const next = new Map(changes.map((c) => [permissionKey(c.module, c.action), c.granted === true]))
  return matrixToEntries(
    matrix.map((mod) => ({ ...mod, actions: mod.actions.map((a) => ({ ...a, granted: next.get(a.key) ?? a.granted })) }))
  )
}

export {
  PERMISSION_ACTION_LABELS,
  permissionActionLabel,
  type PermissionAction,
} from "./constants"
