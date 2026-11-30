import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { CommsActor } from "@/lib/comms/identity"
import { PARENT_DISPLAY_SELECT, parentDisplayName } from "@/lib/comms/groups"

export const REPORT_REASONS = ["Hakaret veya küfür", "Taciz veya tehdit", "Uygunsuz içerik", "Kişisel bilgi paylaşımı", "Spam", "Diğer"]

type Ref = { kind: "staff" | "parent"; id: string }

export const personKey = (r: Ref) => `${r.kind}:${r.id}`
export const actorKey = (a: CommsActor) => (a.kind === "staff" ? `staff:${a.staffId}` : `parent:${a.parentId}`)
export const actorName = (a: CommsActor) =>
  a.kind === "staff" ? `${a.firstName} ${a.lastName}`.trim() : a.displayName

export function parseKey(key: string): Ref | null {
  const m = /^(staff|parent):(.+)$/.exec(key)
  return m ? { kind: m[1] as Ref["kind"], id: m[2] } : null
}

const idsOf = (keys: string[], kind: Ref["kind"]) =>
  keys.map(parseKey).flatMap((r) => (r && r.kind === kind ? [r.id] : []))

/** Bu kişinin engellediği kimlikler */
export async function blockedKeys(blockerKey: string): Promise<string[]> {
  const rows = await prisma.commsBlock.findMany({ where: { blockerKey }, select: { blockedKey: true } })
  return rows.map((r) => r.blockedKey)
}

/** Bu göndereni engelleyenler (bildirim gitmez) */
export async function blockersOf(blockedKey: string) {
  const rows = await prisma.commsBlock.findMany({ where: { blockedKey }, select: { blockerKey: true } })
  const keys = rows.map((r) => r.blockerKey)
  return { staff: new Set(idsOf(keys, "staff")), parent: new Set(idsOf(keys, "parent")) }
}

/** Engellenenlerin mesajlarını dışarıda bırakan koşul (NULL gönderen görünür kalır). */
export function notBlockedWhere(keys: string[]): Prisma.ClassGroupMessageWhereInput[] {
  const staff = idsOf(keys, "staff")
  const parent = idsOf(keys, "parent")
  return [
    ...(staff.length ? [{ OR: [{ senderStaffId: null }, { senderStaffId: { notIn: staff } }] }] : []),
    ...(parent.length ? [{ OR: [{ senderParentId: null }, { senderParentId: { notIn: parent } }] }] : []),
  ]
}

/** Engellenen kişilerin görünen adları */
export async function namesOf(keys: string[]): Promise<Map<string, string>> {
  const [staff, parents] = await Promise.all([
    prisma.staff.findMany({ where: { id: { in: idsOf(keys, "staff") } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.parent.findMany({ where: { id: { in: idsOf(keys, "parent") } }, select: PARENT_DISPLAY_SELECT }),
  ])
  return new Map([
    ...staff.map((s) => [`staff:${s.id}`, `${s.firstName} ${s.lastName}`.trim()] as const),
    ...parents.map((p) => [`parent:${p.id}`, parentDisplayName(p)] as const),
  ])
}
