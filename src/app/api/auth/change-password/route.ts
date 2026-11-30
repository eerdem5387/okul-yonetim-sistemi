import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcrypt"
import { prisma } from "@/lib/prisma"
import { unauthorizedResponse } from "@/lib/auth/api-guard"
import { readBearerToken, verifySessionToken } from "@/lib/auth/session-token"

/**
 * POST /api/auth/change-password — personel kendi şifresini değiştirir.
 *
 * Hesap her zaman imzalı oturum token'ından belirlenir; gövdedeki staffId / tcNumber / isFirstLogin
 * dikkate alınmaz. Şifresi olan hesapta mevcut şifre zorunludur, şifresi olmayan hesapta (ilk giriş)
 * mevcut şifre TC kimlik numarasıdır.
 * Hatalı mevcut şifre 400 döner: 401, istemcide oturumu kapatır.
 */
export async function POST(request: NextRequest) {
  try {
    const verified = verifySessionToken(readBearerToken(request), "staff")
    if (!verified || verified.legacy) return unauthorizedResponse()

    const body = await request.json().catch(() => ({}))
    const oldPassword = typeof body.oldPassword === "string" ? body.oldPassword : ""
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : ""

    if (newPassword.length < 6) {
      return NextResponse.json({ error: "Yeni şifre en az 6 karakter olmalıdır" }, { status: 400 })
    }

    const staff = await prisma.staff.findUnique({ where: { id: verified.subjectId } })
    if (!staff || !staff.isActive) return unauthorizedResponse()

    const matches = staff.password
      ? await bcrypt.compare(oldPassword, staff.password)
      : oldPassword === staff.tcNumber
    if (!matches) {
      return NextResponse.json({ error: "Mevcut şifre hatalı" }, { status: 400 })
    }
    if (newPassword === staff.tcNumber) {
      return NextResponse.json({ error: "Yeni şifre TC Kimlik numaranız olamaz" }, { status: 400 })
    }

    const updatedStaff = await prisma.staff.update({
      where: { id: staff.id },
      data: {
        password: await bcrypt.hash(newPassword, 10),
        isFirstLogin: false,
        mustChangePassword: false,
        lastLoginAt: new Date(),
      },
    })

    return NextResponse.json({
      success: true,
      message: "Şifre başarıyla değiştirildi",
      staff: {
        id: updatedStaff.id,
        firstName: updatedStaff.firstName,
        lastName: updatedStaff.lastName,
        department: updatedStaff.department,
        isFirstLogin: updatedStaff.isFirstLogin,
      },
    })
  } catch (error) {
    console.error("Error changing password:", error)
    return NextResponse.json({ error: "Şifre değiştirilirken bir hata oluştu" }, { status: 500 })
  }
}
