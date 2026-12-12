import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"

/** Okul geneli ayar okuma: kayıt yoksa varsayılan; kayıttaki eksik alanlar varsayılandan tamamlanır. */
export async function getAppSetting<T extends Record<string, unknown>>(key: string, defaults: T): Promise<T> {
  const row = await prisma.appSetting.findUnique({ where: { key } }).catch(() => null)
  const value = row?.value
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaults
  return { ...defaults, ...(value as Partial<T>) }
}

export async function setAppSetting(key: string, value: Record<string, unknown>, staffId: string | null) {
  return prisma.appSetting.upsert({
    where: { key },
    create: { key, value: value as Prisma.InputJsonValue, updatedBy: staffId },
    update: { value: value as Prisma.InputJsonValue, updatedBy: staffId },
  })
}
