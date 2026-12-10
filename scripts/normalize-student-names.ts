/**
 * Öğrenci ad/soyadlarını "Emre Erdem" biçimine getirir (her kelimenin ilk harfi büyük, Türkçe kurallarıyla).
 *
 *   npx tsx scripts/normalize-student-names.ts            → yalnızca önizleme (hiçbir şey yazmaz)
 *   npx tsx scripts/normalize-student-names.ts --apply    → önce yedek JSON yazar, sonra günceller
 *
 * Büyük harfle yazılmış adlarda "I" harfinin "ı" mı "i" mi olduğu belli değildir (ör. "EMIR" → Emir mi Emır mı?).
 * Bu durumda sistemde düzgün yazılmış adlardaki kullanım sözlük olarak kullanılır; karar verilemeyenler raporlanır.
 */
import { writeFileSync, mkdirSync } from "fs"
import path from "path"
import { prisma } from "../src/lib/prisma"

const APPLY = process.argv.includes("--apply")

const lower = (s: string) => s.toLocaleLowerCase("tr-TR")
const upper = (s: string) => s.toLocaleUpperCase("tr-TR")

/** Tek kelime: ilk harf büyük, kalanı küçük. Tire ve kesme işaretinden sonrası da büyük başlar (Ayşe-Nur, D'Angelo değil: O'nun yok). */
function titleWord(w: string): string {
  return w
    .split("-")
    .map((part) => (part ? upper(part[0]) + lower(part.slice(1)) : part))
    .join("-")
}

export function cleanSpaces(s: string): string {
  return s
    .normalize("NFC")
    .replace(/[ \t\r\n]/g, " ")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim()
}

function isAllUpper(s: string): boolean {
  return /[A-ZÇĞİÖŞÜI]/.test(s) && s === upper(s)
}

type Dict = Map<string, Map<string, number>> // ASCII anahtarı → (yazılış → sayı)

const asciiKey = (w: string) =>
  lower(w)
    .replace(/ı/g, "i")
    .replace(/i̇/g, "i")

/** Tamamı büyük olmayan (elle düzgün girilmiş) adlardan kelime sözlüğü */
function buildDict(names: string[]): Dict {
  const dict: Dict = new Map()
  for (const raw of names) {
    const s = cleanSpaces(raw)
    if (!s || isAllUpper(s) || s === lower(s)) continue
    for (const w of s.split(/[\s-]+/)) {
      if (!w || w !== titleWord(w)) continue // yalnızca zaten "Emre" biçimindekiler
      const k = asciiKey(w)
      const m = dict.get(k) ?? new Map<string, number>()
      m.set(w, (m.get(w) ?? 0) + 1)
      dict.set(k, m)
    }
  }
  return dict
}

type WordResult = { word: string; uncertain: boolean }

/** Büyük harfli kaynakta "I" varsa ı/i belirsizliğini sözlükle çöz. */
function convertWord(w: string, sourceAllUpper: boolean, dict: Dict): WordResult {
  const plain = titleWord(w)
  if (!sourceAllUpper || !/I/.test(w)) return { word: plain, uncertain: false }
  const forms = dict.get(asciiKey(w))
  if (forms && forms.size) {
    const best = [...forms.entries()].sort((a, b) => b[1] - a[1])[0][0]
    // Sözlükteki yazılış; tirelerin parçaları ayrı tutulduğu için yalnızca harfleri alınır
    return { word: best, uncertain: forms.size > 1 }
  }
  return { word: plain, uncertain: true }
}

function convertName(raw: string, dict: Dict): { value: string; uncertainWords: string[] } {
  const s = cleanSpaces(raw)
  const allUpper = isAllUpper(s)
  const uncertainWords: string[] = []
  const value = s
    .split(" ")
    .map((token) =>
      token
        .split("-")
        .map((part) => {
          if (!part) return part
          const r = convertWord(part, allUpper, dict)
          if (r.uncertain) uncertainWords.push(r.word)
          return r.word
        })
        .join("-")
    )
    .join(" ")
  return { value, uncertainWords }
}

async function main() {
  const students = await prisma.student.findMany({
    select: { id: true, firstName: true, lastName: true, leftAt: true, preEnrollment: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  })

  // Sözlük: öğrenci + veli adlarından (veliler genelde daha özenli girilmiş)
  const parents = await prisma.student.findMany({ select: { motherName: true, fatherName: true } })
  const dict = buildDict([
    ...students.flatMap((s) => [s.firstName, s.lastName]),
    ...parents.flatMap((p) => [p.motherName, p.fatherName]),
  ])

  const changes: Array<{
    id: string
    before: { firstName: string; lastName: string }
    after: { firstName: string; lastName: string }
    uncertain: string[]
  }> = []
  const odd: Array<{ id: string; firstName: string; lastName: string }> = []

  for (const s of students) {
    const f = convertName(s.firstName, dict)
    const l = convertName(s.lastName, dict)
    if (/[^A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛûÄäËëÉéÏïÔô\s'-]/.test(s.firstName + s.lastName) || !f.value || !l.value) {
      odd.push({ id: s.id, firstName: s.firstName, lastName: s.lastName })
    }
    if (f.value !== s.firstName || l.value !== s.lastName) {
      changes.push({
        id: s.id,
        before: { firstName: s.firstName, lastName: s.lastName },
        after: { firstName: f.value, lastName: l.value },
        uncertain: [...f.uncertainWords, ...l.uncertainWords],
      })
    }
  }

  const outDir = path.join(process.cwd(), "scripts", "output")
  mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const report = path.join(outDir, `student-names-${APPLY ? "applied" : "preview"}-${stamp}.json`)
  writeFileSync(report, JSON.stringify({ total: students.length, changes, odd }, null, 2))

  console.log(`Toplam öğrenci: ${students.length}`)
  console.log(`Değişecek: ${changes.length}`)
  console.log(`ı/i belirsiz kelime içeren: ${changes.filter((c) => c.uncertain.length).length}`)
  console.log(`Alışılmadık karakterli: ${odd.length}`)
  console.log(`Rapor: ${report}`)

  if (!APPLY) return

  // Yedek rapor zaten yazıldı (before alanları); tek işlemde güncelle
  await prisma.$transaction(
    changes.map((c) =>
      prisma.student.update({
        where: { id: c.id },
        data: { firstName: c.after.firstName, lastName: c.after.lastName },
        select: { id: true },
      })
    ),
    { timeout: 120_000 } as never
  )
  console.log(`${changes.length} öğrenci güncellendi.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
