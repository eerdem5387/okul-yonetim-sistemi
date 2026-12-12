/** Türkiye cep telefonu: 5XXXXXXXXX (10 hane) biçimine getirir; geçersizse null. */
export function normalizeTrMobile(raw: string | null | undefined): string | null {
  if (!raw) return null
  let d = raw.replace(/\D/g, "")
  if (d.startsWith("0090")) d = d.slice(4)
  else if (d.startsWith("90") && d.length === 12) d = d.slice(2)
  if (d.startsWith("0") && d.length === 11) d = d.slice(1)
  return /^5\d{9}$/.test(d) ? d : null
}

/** 05•• ••• •• 34 */
export function maskPhone(normalized: string): string {
  return `0${normalized.slice(0, 2)}•• ••• •• ${normalized.slice(-2)}`
}
