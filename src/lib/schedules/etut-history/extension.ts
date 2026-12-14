/**
 * Prisma uzantısı: etüt programını belirleyen tablolara yazılmadan HEMEN ÖNCE geçmiş etüt
 * kayıtlarını şimdiye kadar işler. Böylece biten etüt saatleri değişiklikten önceki (gerçekte
 * geçerli olan) programla kaydedilir; değişiklik yalnızca bundan sonraki saatleri etkiler.
 *
 * Senkron hata verirse asıl yazma işlemi engellenmez (yalnızca günlüğe yazılır).
 */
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
let inflight: Promise<unknown> | null = null
let lastDoneAt = 0
const REUSE_MS = 2_000

async function syncBeforeWrite(base: PrismaClient) {
  if (inflight) return inflight
  if (Date.now() - lastDoneAt < REUSE_MS) return
  inflight = syncEtutHistory(base)
    .catch((e) => console.error("[etut-history] senkron başarısız", e))
    .finally(() => {
      lastDoneAt = Date.now()
      inflight = null
    })
  return inflight
}

export function etutHistoryExtension(base: PrismaClient) {
  return Prisma.defineExtension({
    name: "etut-history",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (model && WATCHED_MODELS.has(model) && WRITE_OPERATIONS.has(operation)) {
            await syncBeforeWrite(base)
          }
          return query(args)
        },
      },
    },
  })
}
