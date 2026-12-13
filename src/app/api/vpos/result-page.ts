/** Banka dönüşünden sonra tarayıcıda görünen sayfa: sonucu yazar ve uygulamaya geri döner */
export function resultPage(
  r: { status: "completed" | "failed" | "invalid" | "unknown"; message: string; returnUrl: string | null; orderId?: string | null },
  httpStatus = 200
): Response {
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  const ok = r.status === "completed"
  let back: string | null = null
  if (r.returnUrl) {
    const sep = r.returnUrl.includes("?") ? "&" : "?"
    back = `${r.returnUrl}${sep}durum=${encodeURIComponent(r.status)}${r.orderId ? `&siparis=${encodeURIComponent(r.orderId)}` : ""}`
  }
  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${ok ? "Ödeme tamamlandı" : "Ödeme tamamlanmadı"}</title>
<style>body{font-family:-apple-system,Segoe UI,Arial,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f8fafc;color:#0f172a}
.c{max-width:420px;margin:20px;padding:28px;border-radius:18px;background:#fff;box-shadow:0 10px 30px rgba(15,23,42,.1);text-align:center}
.i{font-size:48px}.t{font-size:22px;font-weight:700;margin:8px 0}a{display:inline-block;margin-top:18px;padding:14px 22px;border-radius:12px;background:#0f766e;color:#fff;text-decoration:none;font-weight:600}</style></head>
<body><div class="c"><div class="i">${ok ? "✅" : "⚠️"}</div><div class="t">${ok ? "Ödeme tamamlandı" : "Ödeme tamamlanmadı"}</div><p>${esc(r.message)}</p>
${back ? `<a href="${esc(back)}">Uygulamaya dön</a><script>setTimeout(function(){location.replace(${JSON.stringify(back)})},1200)</script>` : "<p>Bu pencereyi kapatabilirsiniz.</p>"}
</div></body></html>`
  return new Response(html, { status: httpStatus, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } })
}
