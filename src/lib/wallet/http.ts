import { NextResponse, type NextRequest } from "next/server"
import { resolveStaffActor, type StaffActor } from "@/lib/hr/actor"
import { hasPermission, isSuperAdmin } from "@/lib/permissions"
import type { PermissionAction } from "@/lib/permissions/constants"
import { prisma } from "@/lib/prisma"
import { isWalletError, type WalletErrorCode } from "./errors"
import { resolveTerminal, touchTerminal } from "./pos"
import type { WalletActor } from "./service"
import { isWalletEnabled } from "./settings"

/**
 * Kartlı ödeme API'leri için ortak yetki kapısı.
 *
 * Genel `requireStaffAccess`, ana menü rollerini (müdür, öğrenci işleri…) yetki matrisine bakmadan
 * geçirir. Para hareketinde bu yeterli değil: burada her istek modül.işlem yetkisiyle kontrol edilir
 * (sistem yöneticisi ve departman varsayılanları `hasPermission` içinde).
 */

export type WalletModule = "wallet" | "wallet_pos" | "wallet_products" | "wallet_reports"

export type WalletStaff = StaffActor & {
  superAdmin: boolean
  actor: WalletActor
  can: (module: WalletModule, action: PermissionAction) => Promise<boolean>
}

type GuardResult = { ok: true; staff: WalletStaff } | { ok: false; response: NextResponse }

export function jsonError(message: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status })
}

export async function walletGuard(
  request: NextRequest,
  module: WalletModule,
  action: PermissionAction,
  options?: { write?: boolean }
): Promise<GuardResult> {
  const staff = await resolveStaffActor(request)
  if (!staff) return { ok: false, response: jsonError("Oturum geçersiz.", 401) }
  if (!(await hasPermission(staff.staffId, staff.department, module, action))) {
    return { ok: false, response: jsonError("Bu işlem için yetkiniz yok.", 403) }
  }
  const superAdmin = isSuperAdmin(staff.department, staff.staffId)
  // Modül kapalıyken sistem yöneticisi test işlemi yapabilir; diğer personel ve veliler yapamaz
  if (options?.write && !superAdmin && !(await isWalletEnabled())) {
    return {
      ok: false,
      response: jsonError("Kartlı ödeme modülü henüz kullanıma açılmadı.", 403, { code: "WALLET_DISABLED" }),
    }
  }
  const cache = new Map<string, boolean>()
  return {
    ok: true,
    staff: {
      ...staff,
      superAdmin,
      actor: { id: staff.staffId, type: "staff", name: `${staff.firstName} ${staff.lastName}`.trim() },
      can: async (m, a) => {
        const key = `${m}.${a}`
        if (!cache.has(key)) cache.set(key, await hasPermission(staff.staffId, staff.department, m, a))
        return cache.get(key)!
      },
    },
  }
}

const NOT_FOUND: WalletErrorCode[] = [
  "WALLET_NOT_FOUND",
  "STUDENT_NOT_FOUND",
  "TOPUP_NOT_FOUND",
  "SALE_NOT_FOUND",
  "CARD_NOT_FOUND",
  "PRODUCT_NOT_FOUND",
  "SALE_POINT_NOT_FOUND",
]
const CONFLICT: WalletErrorCode[] = ["DUPLICATE_DOCUMENT", "OPENING_EXISTS", "INSUFFICIENT_BALANCE"]

/** Servis hatalarını kullanıcıya gösterilecek yanıta çevirir; beklenmeyen hata 500 olur. */
export function walletErrorResponse(error: unknown, context: string) {
  if (isWalletError(error)) {
    const status = NOT_FOUND.includes(error.code) ? 404 : CONFLICT.includes(error.code) ? 409 : 400
    return jsonError(error.message, status, { code: error.code, details: error.details ?? undefined })
  }
  console.error(`[wallet] ${context}`, error)
  return jsonError("İşlem tamamlanamadı. Lütfen tekrar deneyin.", 500)
}

export async function readJson<T>(request: NextRequest): Promise<Partial<T>> {
  const body = await request.json().catch(() => null)
  return body && typeof body === "object" ? (body as Partial<T>) : {}
}

export function str(value: unknown, max = 500): string | null {
  if (typeof value !== "string") return null
  const t = value.trim()
  return t ? t.slice(0, max) : null
}

// ── Kasa (POS) ──────────────────────────────────────────────────────────────

type PosTerminal = NonNullable<Awaited<ReturnType<typeof resolveTerminal>>>

type PosGuardResult =
  | { ok: true; terminal: PosTerminal; staff: WalletStaff | null }
  | { ok: false; response: NextResponse }

/**
 * Kasa uçları: cihaz anahtarı her zaman; `cashier` verilirse kasiyerin personel oturumu ve
 * o modül.işlem yetkisi de istenir. `write`: modül kapalıyken para hareketi reddedilir.
 */
export async function posGuard(
  request: NextRequest,
  options?: { cashier?: { module: WalletModule; action: PermissionAction }; write?: boolean }
): Promise<PosGuardResult> {
  const terminal = await resolveTerminal(request)
  if (!terminal) {
    return { ok: false, response: jsonError("Bu bilgisayar kasa olarak eşleştirilmemiş.", 401, { code: "TERMINAL_UNKNOWN" }) }
  }
  void touchTerminal(terminal.id, request.headers.get("x-app-version"))
  let staff: WalletStaff | null = null
  if (options?.cashier) {
    const auth = await walletGuard(request, options.cashier.module, options.cashier.action)
    if (!auth.ok) {
      const status = auth.response.status
      return {
        ok: false,
        response: jsonError(
          status === 401 ? "Kasiyer oturumu sona erdi; yeniden giriş yapın." : "Bu kasiyerin bu işlem için yetkisi yok.",
          status,
          { code: status === 401 ? "CASHIER_LOGIN" : "CASHIER_FORBIDDEN" }
        ),
      }
    }
    staff = auth.staff
  }
  // Modül kapalıyken yalnızca sistem yöneticisi kasiyer olarak test satışı yapabilir
  if (options?.write && !staff?.superAdmin && !(await isWalletEnabled())) {
    return { ok: false, response: jsonError("Kartlı ödeme modülü henüz kullanıma açılmadı.", 403, { code: "WALLET_DISABLED" }) }
  }
  return { ok: true, terminal, staff }
}

/** Verilen personelin hepsi sistem yöneticisi mi (modül kapalıyken kasa test satışlarının aktarımı için) */
export async function allSuperAdmins(staffIds: readonly string[]): Promise<boolean> {
  if (!staffIds.length) return false
  const rows = await prisma.staff.findMany({ where: { id: { in: [...staffIds] } }, select: { id: true, department: true } })
  return rows.length === new Set(staffIds).size && rows.every((r) => isSuperAdmin(r.department, r.id))
}
