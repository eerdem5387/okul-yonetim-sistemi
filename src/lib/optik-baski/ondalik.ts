/** "0,5", "0.5", "-.5", "−0,5" → sayı; tamamlanmamış ya da geçersiz yazım → null */
export function ondalikOku(v: string): number | null {
  const t = v.trim().replace(/[−–]/g, "-").replace(",", ".")
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null
}
