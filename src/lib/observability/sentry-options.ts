/**
 * Sentry ortak ayarları. DSN yoksa Sentry hiç başlatılmaz (kapalı).
 * Kişisel veri gönderilmez: istek gövdesi, çerez, Authorization başlığı ve TC benzeri sayılar ayıklanır.
 */
import type { ErrorEvent, EventHint } from "@sentry/nextjs"

const TC_LIKE = /\b\d{11}\b/g
const PHONE_LIKE = /\b0?5\d{9}\b/g

function scrub(text: string | undefined): string | undefined {
  return text?.replace(TC_LIKE, "[tc]").replace(PHONE_LIKE, "[tel]")
}

export function beforeSend(event: ErrorEvent, _hint?: EventHint): ErrorEvent | null {
  if (event.request) {
    delete event.request.cookies
    delete event.request.data
    if (event.request.headers) {
      delete event.request.headers.authorization
      delete event.request.headers.Authorization
      delete event.request.headers.cookie
    }
    event.request.query_string = undefined
    event.request.url = scrub(event.request.url)
  }
  if (event.user) {
    // Yalnızca kimlik numarası (personel/veli id) kalır
    event.user = event.user.id ? { id: String(event.user.id) } : undefined
  }
  event.message = scrub(event.message)
  for (const ex of event.exception?.values ?? []) ex.value = scrub(ex.value)
  return event
}

export function sentryBaseOptions(dsn: string | undefined) {
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    tracesSampleRate: 0.05,
    sendDefaultPii: false,
    beforeSend,
  }
}
