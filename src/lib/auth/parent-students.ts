import { prisma } from "@/lib/prisma"

/**
 * Bir veli hesabının erişebildiği öğrenciler.
 *
 * Veli hesabı öğrencinin TC'si ile açılır (`Parent.studentTcNumber`), bu yüzden o öğrenci her zaman
 * hesabın öğrencisidir. `ParentStudent` satırları yalnızca anne/baba bilgisi girilmiş öğrencilerde
 * oluşur; anne/baba bilgisi boş öğrencilerde bağlantı satırı olmadığından öğrenci TC'si yedek olarak
 * kullanılır. Sıra: hesabın kendi öğrencisi önce, sonra diğer bağlı öğrenciler.
 */
export async function getParentStudentIds(parent: {
  studentTcNumber: string | null
  students: { studentId: string }[]
}): Promise<string[]> {
  const ids: string[] = []
  if (parent.studentTcNumber) {
    const own = await prisma.student.findUnique({
      where: { tcNumber: parent.studentTcNumber },
      select: { id: true },
    })
    if (own) ids.push(own.id)
  }
  for (const link of parent.students) {
    if (!ids.includes(link.studentId)) ids.push(link.studentId)
  }
  return ids
}
