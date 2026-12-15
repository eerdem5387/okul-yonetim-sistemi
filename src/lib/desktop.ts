/**
 * Masaüstü uygulaması köprüsü.
 *
 * Panel, Okul Yönetim Sistemi masaüstü uygulamasında açıldığında uygulama sayfaya
 * `window.__OKUL_DESKTOP__` nesnesini ekler. Tarayıcıda bu nesne yoktur; buradaki
 * yardımcılar o durumda sessizce tarayıcı davranışına döner.
 */

type DesktopBridge = {
  version: string
  platform: "macos" | "windows" | "linux"
  printHtml: (html: string, title?: string) => Promise<void>
}

declare global {
  interface Window {
    __OKUL_DESKTOP__?: DesktopBridge
  }
}

export function desktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null
  return window.__OKUL_DESKTOP__ ?? null
}

export function isDesktopApp(): boolean {
  return desktopBridge() !== null
}
