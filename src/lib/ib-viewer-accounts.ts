/** IB Viewer hesap formu doğrulaması (web + mobil aynı API'yi kullanır). */

export const IB_VIEWER_PASSWORD_MIN = 8

const USERNAME_RE = /^[\p{L}\p{N}._@-]{3,50}$/u
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type IbViewerAccountInput = {
  username?: string
  password?: string
  fullName?: string
  email?: string | null
  organization?: string | null
  isActive?: boolean
}

type Result = { ok: true; data: IbViewerAccountInput } | { ok: false; error: string }

const str = (v: unknown): string | undefined => (typeof v === "string" ? v.trim() : undefined)

/**
 * `mode: "create"` → kullanıcı adı, şifre, ad soyad zorunlu.
 * `mode: "update"` → yalnızca gönderilen alanlar değişir; boş şifre "değiştirme" demektir.
 */
export function parseIbViewerAccountInput(body: unknown, mode: "create" | "update"): Result {
  if (!body || typeof body !== "object") return { ok: false, error: "Geçersiz istek" }
  const b = body as Record<string, unknown>
  const data: IbViewerAccountInput = {}

  const username = str(b.username)
  if (username) {
    if (!USERNAME_RE.test(username)) {
      return {
        ok: false,
        error: "Kullanıcı adı 3-50 karakter olmalı; yalnızca harf, rakam ve . _ @ - içerebilir",
      }
    }
    data.username = username
  } else if (mode === "create") {
    return { ok: false, error: "Kullanıcı adı gereklidir" }
  }

  const password = typeof b.password === "string" ? b.password : ""
  if (password) {
    if (password.length < IB_VIEWER_PASSWORD_MIN) {
      return { ok: false, error: `Şifre en az ${IB_VIEWER_PASSWORD_MIN} karakter olmalıdır` }
    }
    if (password.length > 200) return { ok: false, error: "Şifre çok uzun" }
    data.password = password
  } else if (mode === "create") {
    return { ok: false, error: "Şifre gereklidir" }
  }

  const fullName = str(b.fullName)
  if (fullName !== undefined) {
    if (!fullName) return { ok: false, error: "Ad soyad gereklidir" }
    if (fullName.length > 120) return { ok: false, error: "Ad soyad çok uzun" }
    data.fullName = fullName
  } else if (mode === "create") {
    return { ok: false, error: "Ad soyad gereklidir" }
  }

  if (b.email !== undefined) {
    const email = str(b.email) ?? ""
    if (email && (!EMAIL_RE.test(email) || email.length > 200)) {
      return { ok: false, error: "Geçerli bir e-posta adresi girin" }
    }
    data.email = email || null
  }

  if (b.organization !== undefined) {
    const organization = str(b.organization) ?? ""
    if (organization.length > 200) return { ok: false, error: "Kurum adı çok uzun" }
    data.organization = organization || null
  }

  if (b.isActive !== undefined) {
    if (typeof b.isActive !== "boolean") return { ok: false, error: "Geçersiz aktiflik değeri" }
    data.isActive = b.isActive
  }

  return { ok: true, data }
}

/** Yanıtlarda şifre hash'i asla dönmez. */
export function toSafeIbViewer<T extends { password: string }>(viewer: T): Omit<T, "password"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, ...rest } = viewer
  return rest
}
