"use client"

/** IB Viewer tarayıcı oturumu (localStorage) ve yetkili istek yardımcıları. */

const TOKEN_KEY = "ib_viewer_token"
const ID_KEY = "ib_viewer_id"
const NAME_KEY = "ib_viewer_name"
export const IB_VIEWER_LOGIN_PATH = "/ib-viewer/login"

export function getIbViewerToken(): string | null {
  if (typeof window === "undefined") return null
  return localStorage.getItem(TOKEN_KEY)
}

export function getIbViewerName(): string | null {
  if (typeof window === "undefined") return null
  return localStorage.getItem(NAME_KEY)
}

export function saveIbViewerSession(token: string, viewer: { id: string; fullName: string }) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(ID_KEY, viewer.id)
  localStorage.setItem(NAME_KEY, viewer.fullName)
}

export function clearIbViewerSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(ID_KEY)
  localStorage.removeItem(NAME_KEY)
}

/** Oturum geçersiz/süresi dolmuş: yerel oturumu temizleyip giriş sayfasına gönderir. */
export class IbViewerSessionExpiredError extends Error {
  constructor() {
    super("IB viewer session expired")
  }
}

/** Bearer token ile istek atar; 401 gelirse oturumu temizler ve IbViewerSessionExpiredError fırlatır. */
export async function ibViewerFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set("Authorization", `Bearer ${getIbViewerToken() ?? ""}`)
  const res = await fetch(path, { ...init, headers, cache: "no-store" })
  if (res.status === 401) {
    clearIbViewerSession()
    throw new IbViewerSessionExpiredError()
  }
  return res
}

/** URL'deki ?yil=<academicYearId|all> değeri (personel panelindeki arşiv parametresiyle aynı). */
export function readYearParam(): string {
  if (typeof window === "undefined") return ""
  return new URLSearchParams(window.location.search).get("yil") ?? ""
}

export function yearQuery(yil: string): string {
  return yil ? `academicYearId=${encodeURIComponent(yil)}` : ""
}

export type IbAcademicYearOption = { id: string; name: string; isActive: boolean; eventCount: number }
