"use client"

import * as Sentry from "@sentry/nextjs"
import { useEffect } from "react"

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="tr">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
        <h1 style={{ fontSize: 20 }}>Beklenmeyen bir hata oluştu</h1>
        <p style={{ color: "#475569" }}>Sayfayı yenileyin. Sorun sürerse sistem yöneticisine haber verin.</p>
        <button onClick={() => reset()} style={{ marginTop: 12, padding: "8px 14px" }}>
          Tekrar dene
        </button>
      </body>
    </html>
  )
}
