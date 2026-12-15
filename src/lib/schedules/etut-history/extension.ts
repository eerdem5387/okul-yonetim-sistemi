/**
 * Prisma uzantısı: etüt programını belirleyen tablolara yazılmadan HEMEN ÖNCE geçmiş etüt
 * kayıtlarını şimdiye kadar işler. Böylece biten etüt saatleri değişiklikten önceki (gerçekte
 * geçerli olan) programla kaydedilir; değişiklik yalnızca bundan sonraki saatleri etkiler.
 *
 * Senkron hata verirse ya da gecikirse asıl yazma işlemi engellenmez (yalnızca günlüğe yazılır).
 */
import { AsyncLocalStorage } from "node:async_hooks"
import { Prisma, type PrismaClient } from "@prisma/client"
import { syncEtutHistory } from "./sync"

const WATCHED_MODELS = new Set<string>([
  "StudyGroup",
  "StudyGroupStudent",
  "StudyGroupSession",
  "Club",
  "ClubSchedule",
  "ClubGroup",
  "ClubGroupStudent",
  "ClubScheduleExclusion",
  "ClubSelection",
  "GradeEtutExam",
  "GradeEtutExamProctor",
  "Holiday",
])

const WRITE_OPERATIONS = new Set<string>([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
])

/** Aynı süreçte peş peşe gelen yazmalar için tek senkron (ör. toplu öğrenci ataması). */
let inflight: { promise: Promise<unknown>; startedAt: number } | null = null
let lastDoneAt = 0
const REUSE_MS = 2_000
/** Yazma işlemi senkronu en fazla bu kadar bekler; aşılırsa yazma yine yapılır (kayıt asla engellenmez). */
const WAIT_BUDGET_MS = 3_000
/** Bu süreden eski, bitmemiş senkron (ör. dondurulan sunucusuz örnekte kalmış) yok sayılır. */
const STALE_MS = 30_000

/** Bu blok içindeki yazmalar senkron çalıştırmaz (çağıran senkronu kendisi önceden yapmıştır). */
const skipSync = new AsyncLocalStorage<boolean>()

export function runWithoutEtutSync<T>(fn: () => Promise<T>): Promise<T> {
  return skipSync.run(true, fn)
}

/**
 * Biten etüt saatlerini kaydeder; en fazla WAIT_BUDGET_MS bekler. Hata ya da gecikme yazmayı engellemez.
 * Toplu kayıt gibi işlemlerde işlemden (transaction) ÖNCE çağrılmalı.
 */
export async function syncEtutHistoryBeforeWrite(client: PrismaClient): Promise<void> {
  const now = Date.now()
  if (inflight && now - inflight.startedAt > STALE_MS) inflight = null
  if (!inflight) {
    if (now - lastDoneAt < REUSE_MS) return
    const promise = syncEtutHistory(client)
      .catch((e) => console.error("[etut-history] senkron başarısız", e))
      .finally(() => {
        lastDoneAt = Date.now()
        if (inflight?.promise === promise) inflight = null
      })
    inflight = { promise, startedAt: now }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const timedOut = await Promise.race([
    inflight.promise.then(() => false),
    new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(true), WAIT_BUDGET_MS)
    }),
  ])
  if (timer) clearTimeout(timer)
  if (timedOut) console.warn("[etut-history] senkron gecikti; yazma beklemeden devam ediyor")
}

export function etutHistoryExtension(base: PrismaClient) {
  return Prisma.defineExtension({
    name: "etut-history",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (model && WATCHED_MODELS.has(model) && WRITE_OPERATIONS.has(operation) && !skipSync.getStore()) {
            await syncEtutHistoryBeforeWrite(base)
          }
          return query(args)
        },
      },
    },
  })
}
