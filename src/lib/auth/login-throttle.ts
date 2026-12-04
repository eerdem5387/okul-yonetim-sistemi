import { createHash } from "crypto"
import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

/** Aynı hesap için bu sürede en fazla bu kadar deneme yapılabilir; başarılı giriş sayacı sıfırlar. */
const MAX_ATTEMPTS = 10
const WINDOW_MINUTES = 15

type Kind = "staff" | "parent" | "ib_viewer"

/** Kimlik (TC / kullanıcı adı) düz metin olarak saklanmaz. IB kullanıcı adları büyük/küçük harf duyarsız sayılır. */
function throttleKey(kind: Kind, identifier: string): string {
  const normalized = kind === "ib_viewer" ? identifier.trim().toLowerCase() : identifier.trim()
  return `${kind}:${createHash("sha256").update(normalized).digest("hex")}`
}

/**
 * Denemeyi sayar; sınır aşıldıysa 429 yanıtı döner. Şifre kontrolünden ÖNCE çağrılır: sayaç tek
 * sorguda artırıldığı için eşzamanlı istekler sınırı aşamaz.
 */
export async function consumeLoginAttempt(kind: Kind, tcNumber: string): Promise<NextResponse | null> {
  const key = throttleKey(kind, tcNumber)
  const rows = await prisma.$queryRaw<{ failures: number }[]>`
    INSERT INTO "login_throttles" ("key", "failures", "windowStart")
    VALUES (${key}, 1, (now() AT TIME ZONE 'UTC'))
    ON CONFLICT ("key") DO UPDATE SET
      "failures" = CASE
        WHEN "login_throttles"."windowStart" < (now() AT TIME ZONE 'UTC') - make_interval(mins => ${WINDOW_MINUTES}::int)
        THEN 1 ELSE "login_throttles"."failures" + 1 END,
      "windowStart" = CASE
        WHEN "login_throttles"."windowStart" < (now() AT TIME ZONE 'UTC') - make_interval(mins => ${WINDOW_MINUTES}::int)
        THEN (now() AT TIME ZONE 'UTC') ELSE "login_throttles"."windowStart" END
    RETURNING "failures"`
  if ((rows[0]?.failures ?? 0) <= MAX_ATTEMPTS) return null
  return NextResponse.json(
    { error: `Çok fazla hatalı deneme yapıldı. ${WINDOW_MINUTES} dakika sonra tekrar deneyin.` },
    { status: 429 }
  )
}

export async function clearLoginAttempts(kind: Kind, tcNumber: string): Promise<void> {
  await prisma.loginThrottle.deleteMany({ where: { key: throttleKey(kind, tcNumber) } })
}
