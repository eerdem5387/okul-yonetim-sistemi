import { sanitizeSearchInput, toAsciiFold } from "@/lib/turkish-search"

/** Yüklü öğrenci listesinde arama: Türkçe harf ve kelime sırası fark etmez, TC ile de bulunur. */
export function matchStudents<T extends { firstName: string; lastName: string; tcNumber: string }>(students: T[], query: string): T[] {
  const tokens = toAsciiFold(sanitizeSearchInput(query)).split(/\s+/).filter(Boolean)
  if (!tokens.length) return students
  return students.filter((s) => {
    const haystack = toAsciiFold(sanitizeSearchInput(`${s.firstName} ${s.lastName} ${s.tcNumber ?? ""}`))
    return tokens.every((t) => haystack.includes(t))
  })
}
