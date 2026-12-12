/**
 * İşlem geçmişi: Prisma istemci uzantısı.
 *
 * - Yalnızca AUDITED_MODELS'teki modellerin yazma işlemleri kaydedilir.
 * - İşlemi yapan kişi isteğin Authorization başlığından çözülür; istek dışında (betik, cron) "Sistem".
 * - Kayıt yazımı yanıt gönderildikten sonra yapılır (next/server `after`); kayıt yazılamazsa asıl işlem
 *   etkilenmez. Toplu işlemlerde (createMany/updateMany/deleteMany) satır başına değil tek kayıt yazılır.
 */
import { Prisma, type PrismaClient } from "@prisma/client"
import { readBearerToken, verifySessionToken } from "@/lib/auth/session-token"
import { AUDITED_MODELS, diffRecords, snapshotData, snapshotRecord } from "./diff"

type Actor = { actorId: string | null; actorType: string; actorName: string | null; ip: string | null; path: string | null }

const SYSTEM: Actor = { actorId: null, actorType: "system", actorName: "Sistem", ip: null, path: null }
const nameCache = new Map<string, { name: string; at: number }>()
const NAME_TTL_MS = 10 * 60 * 1000

async function requestHeaders(): Promise<Headers | null> {
  try {
    const mod = await import("next/headers")
    return await mod.headers()
  } catch {
    return null // istek dışında (betik, cron iç çağrısı vb.)
  }
}

async function resolveName(base: PrismaClient, kind: string, id: string): Promise<string | null> {
  const key = `${kind}:${id}`
  const cached = nameCache.get(key)
  if (cached && Date.now() - cached.at < NAME_TTL_MS) return cached.name
  let name: string | null = null
  try {
    if (kind === "staff") {
      const s = await base.staff.findUnique({ where: { id }, select: { firstName: true, lastName: true } })
      name = s ? `${s.firstName} ${s.lastName}` : null
    } else if (kind === "parent") {
      const p = await base.parent.findUnique({ where: { id }, select: { studentTcNumber: true } })
      const st = p
        ? await base.student.findFirst({ where: { tcNumber: p.studentTcNumber }, select: { firstName: true, lastName: true } })
        : null
      name = st ? `${st.firstName} ${st.lastName} velisi` : p ? "Veli" : null
    }
  } catch {
    name = null
  }
  if (name) nameCache.set(key, { name, at: Date.now() })
  return name
}

async function currentActor(base: PrismaClient, h: Headers | null): Promise<Actor> {
  if (!h) return SYSTEM
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null
  const path = h.get("x-invoke-path") || h.get("x-matched-path") || null
  const verified = verifySessionToken(readBearerToken({ headers: h }))
  if (!verified) return { ...SYSTEM, ip, path, actorName: h.get("authorization") ? "Bilinmeyen oturum" : "Sistem" }
  return {
    actorId: verified.subjectId,
    actorType: verified.kind,
    actorName: await resolveName(base, verified.kind, verified.subjectId),
    ip,
    path,
  }
}

async function schedule(task: () => Promise<void>) {
  try {
    const { after } = await import("next/server")
    after(task)
  } catch {
    await task().catch(() => {})
  }
}

function delegate(base: PrismaClient, model: string) {
  const key = model.charAt(0).toLowerCase() + model.slice(1)
  return (base as unknown as Record<string, { findUnique: (a: unknown) => Promise<unknown> }>)[key]
}

function idOf(value: unknown): string | null {
  if (value && typeof value === "object" && "id" in value && typeof (value as { id: unknown }).id === "string") {
    return (value as { id: string }).id
  }
  return null
}

const WRITE_OPS = new Set(["create", "update", "upsert", "delete", "createMany", "createManyAndReturn", "updateMany", "deleteMany"])

export function auditExtension(base: PrismaClient) {
  return Prisma.defineExtension({
    name: "audit-log",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const mode = model ? AUDITED_MODELS[model] : undefined
          if (!mode || !WRITE_OPS.has(operation)) return query(args)

          const a = (args ?? {}) as { where?: Record<string, unknown>; data?: unknown; create?: unknown }
          let before: Record<string, unknown> | null = null
          if (mode === "diff" && (operation === "update" || operation === "upsert" || operation === "delete") && a.where) {
            try {
              before = (await delegate(base, model).findUnique({ where: a.where })) as Record<string, unknown> | null
            } catch {
              before = null
            }
          }

          const result = await query(args)
          // İstek başlıkları yanıt gönderilmeden okunur; kayıt yazımı sonra yapılır
          const reqHeaders = await requestHeaders()

          void schedule(async () => {
            try {
              let changes: unknown = null
              let recordId: string | null = idOf(result) ?? idOf(before) ?? (typeof a.where?.id === "string" ? a.where.id : null)
              let action: string = operation
              if (operation === "update" || operation === "upsert") {
                if (operation === "upsert" && !before) action = "create"
                else if (operation === "upsert") action = "update"
                changes =
                  mode === "diff"
                    ? before
                      ? diffRecords(before, result as Record<string, unknown>)
                      : snapshotRecord(result as Record<string, unknown>)
                    : snapshotData(a.data ?? a.create)
                if (action === "update" && changes === null) return // değişiklik yok
              } else if (operation === "create") {
                changes = mode === "diff" ? snapshotRecord(result as Record<string, unknown>) : snapshotData(a.data)
              } else if (operation === "delete") {
                changes = snapshotRecord(before ?? (result as Record<string, unknown>))
              } else {
                recordId = null
                const count =
                  Array.isArray(result) ? result.length : (result as { count?: number } | null)?.count ?? null
                if (count === 0) return
                changes = { count, where: a.where ?? null }
              }
              const actor = await currentActor(base, reqHeaders)
              await base.auditLog.create({
                data: {
                  actorId: actor.actorId,
                  actorType: actor.actorType,
                  actorName: actor.actorName,
                  ip: actor.ip,
                  path: actor.path,
                  model,
                  recordId,
                  action,
                  changes: (changes ?? undefined) as Prisma.InputJsonValue | undefined,
                },
              })
            } catch (e) {
              console.warn("[audit] kayıt yazılamadı", model, operation, e instanceof Error ? e.message : e)
            }
          })

          return result
        },
      },
    },
  })
}
