import { randomInt } from "crypto"
import type { StaffDepartment } from "@prisma/client"
import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcrypt"
import { prisma } from "@/lib/prisma"
import { forbiddenResponse, requireStaff, unauthorizedResponse } from "@/lib/auth/api-guard"
import { clearLoginAttempts } from "@/lib/auth/login-throttle"
import { readBearerToken, verifySessionToken } from "@/lib/auth/session-token"
import { isSuperAdmin } from "@/lib/permissions"

/** Personel şifresini sıfırlayabilenler (sistem yöneticisine ek olarak) */
const STAFF_RESETTERS: StaffDepartment[] = ["MUDUR", "KURUCU"]
/** Veli şifresini sıfırlayabilenler (sistem yöneticisine ek olarak) */
const PARENT_RESETTERS: StaffDepartment[] = ["MUDUR", "KURUCU", "MUDUR_YARDIMCISI", "OGRENCI_ISLERI"]
/** Bu hesapları yalnızca sistem yöneticisi sıfırlar (yetki yükseltmeyi önler) */
const PROTECTED: StaffDepartment[] = ["SUPER_ADMIN", "MUDUR", "KURUCU"]

/** Karışan karakterler (0/O, 1/l/I) yok */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

function temporaryPassword(): string {
  return Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")
}

/**
 * POST { kind: "staff", staffId } | { kind: "parent", studentId }
 * Rastgele geçici şifre üretir ve yalnızca bu yanıtta döner; kullanıcı ilk girişte değiştirir.
 */
export async function POST(request: NextRequest) {
  const auth = await requireStaff(request)
  if (!auth.ok) return auth.response
  // İmzasız eski token'lar taklit edilebilir; bu işlem için kabul edilmez
  if (verifySessionToken(readBearerToken(request), "staff")?.legacy !== false) return unauthorizedResponse()
  const actor = auth.value
  const superAdmin = isSuperAdmin(actor.department, actor.staffId)

  try {
    const body = await request.json().catch(() => ({}))
    const temporary = temporaryPassword()
    const password = await bcrypt.hash(temporary, 10)

    if (body.kind === "staff" && typeof body.staffId === "string") {
      if (!superAdmin && !STAFF_RESETTERS.includes(actor.department)) return forbiddenResponse()
      const staff = await prisma.staff.findUnique({ where: { id: body.staffId } })
      if (!staff) return NextResponse.json({ error: "Personel bulunamadı" }, { status: 404 })
      const isProtected = PROTECTED.includes(staff.department) || isSuperAdmin(staff.department, staff.id)
      if (!superAdmin && isProtected) {
        return forbiddenResponse("Bu hesabın şifresini yalnızca sistem yöneticisi sıfırlayabilir.")
      }
      await prisma.staff.update({
        where: { id: staff.id },
        data: { password, mustChangePassword: true, isFirstLogin: false },
      })
      await clearLoginAttempts("staff", staff.tcNumber)
      console.info(`[auth] Personel şifresi sıfırlandı: hedef=${staff.id} yapan=${actor.staffId}`)
      return NextResponse.json({ success: true, temporaryPassword: temporary })
    }

    if (body.kind === "parent" && typeof body.studentId === "string") {
      if (!superAdmin && !PARENT_RESETTERS.includes(actor.department)) return forbiddenResponse()
      const student = await prisma.student.findUnique({
        where: { id: body.studentId },
        select: { tcNumber: true },
      })
      const parent = student
        ? await prisma.parent.findUnique({ where: { studentTcNumber: student.tcNumber } })
        : null
      if (!parent) return NextResponse.json({ error: "Veli hesabı bulunamadı" }, { status: 404 })
      await prisma.parent.update({
        where: { id: parent.id },
        data: { password, mustChangePassword: true, isFirstLogin: false },
      })
      await clearLoginAttempts("parent", parent.studentTcNumber)
      console.info(`[auth] Veli şifresi sıfırlandı: hedef=${parent.id} yapan=${actor.staffId}`)
      return NextResponse.json({ success: true, temporaryPassword: temporary })
    }

    return NextResponse.json({ error: "Geçersiz istek" }, { status: 400 })
  } catch (error) {
    console.error("admin-reset-password", error)
    return NextResponse.json({ error: "Şifre sıfırlanamadı" }, { status: 500 })
  }
}
