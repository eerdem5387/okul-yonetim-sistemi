import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { ownCategory, type KisiOnerisi } from "@/lib/randevularim/rules"
import { requireRandevuAccess } from "@/lib/randevularim/server"
import { matchStudents } from "@/lib/students/match"

const LIMIT = 8

type Row = KisiOnerisi & { firstName: string; lastName: string; tcNumber: string }

async function loadRows(category: "ADAY" | "TEKLIF" | "VELI"): Promise<Row[]> {
  if (category === "VELI") {
    const students = await prisma.student.findMany({
      where: { leftAt: null },
      select: { id: true, firstName: true, lastName: true, tcNumber: true, grade: true, motherName: true, motherPhone: true, fatherName: true, fatherPhone: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    })
    return students.map((s) => ({
      ...s,
      studentName: `${s.firstName} ${s.lastName}`,
      parents: [
        { name: s.motherName, phone: s.motherPhone },
        { name: s.fatherName, phone: s.fatherPhone },
      ].filter((p) => p.name?.trim()),
    }))
  }
  const query = {
    where: { sonlandirildi: false },
    select: { id: true, ogrenciAdSoyad: true, sinif: true, veliAdSoyad: true, veliTelefon: true },
    orderBy: { createdAt: "desc" as const },
  }
  const rows = category === "ADAY" ? await prisma.adayOgrenciTespiti.findMany(query) : await prisma.teklifGorusmesi.findMany(query)
  return rows.map((r) => ({
    id: r.id,
    studentName: r.ogrenciAdSoyad,
    grade: r.sinif,
    parents: [{ name: r.veliAdSoyad, phone: r.veliTelefon }],
    firstName: r.ogrenciAdSoyad,
    lastName: r.veliAdSoyad,
    tcNumber: "",
  }))
}

/** Randevu formunu kayıtlı aday, teklif görüşmesi ya da öğrenciden doldurmak için arama */
export async function GET(request: NextRequest) {
  const auth = await requireRandevuAccess(request)
  if (!auth.ok) return auth.response
  const params = request.nextUrl.searchParams
  const category = ownCategory(params.get("category"))
  const q = (params.get("q") ?? "").trim()
  if (!category || q.length < 2) return NextResponse.json([])
  try {
    const found = matchStudents(await loadRows(category), q).slice(0, LIMIT)
    return NextResponse.json(found.map(({ id, studentName, grade, parents }) => ({ id, studentName, grade, parents })) satisfies KisiOnerisi[])
  } catch (error) {
    console.error("Error searching people for appointments:", error)
    return NextResponse.json({ error: "Arama yapılamadı" }, { status: 500 })
  }
}
