import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcrypt"
import { prisma } from "@/lib/prisma"
import { unauthorizedResponse } from "@/lib/auth/api-guard"
import { readBearerToken, verifySessionToken } from "@/lib/auth/session-token"

/**
 * POST /api/auth/parent-change-password — veli kendi şifresini değiştirir.
 * Kurallar change-password ile aynıdır: hesap imzalı token'dan gelir, gövdedeki parentId /
 * isFirstLogin dikkate alınmaz.
 */
export async function POST(request: NextRequest) {
  try {
    const verified = verifySessionToken(readBearerToken(request), "parent")
    if (!verified || verified.legacy) return unauthorizedResponse()

    const body = await request.json().catch(() => ({}))
    const oldPassword = typeof body.oldPassword === "string" ? body.oldPassword.trim() : ""
    // Veli girişi şifreyi kırparak karşılaştırır; kayıt da kırpılmış olmalı
    const newPassword = typeof body.newPassword === "string" ? body.newPassword.trim() : ""

    if (newPassword.length < 6) {
      return NextResponse.json({ error: "Şifre en az 6 karakter olmalıdır" }, { status: 400 })
    }

    const parent = await prisma.parent.findUnique({ where: { id: verified.subjectId } })
    if (!parent || !parent.isActive) return unauthorizedResponse()

    const matches = parent.password
      ? await bcrypt.compare(oldPassword, parent.password)
      : oldPassword === parent.studentTcNumber
    if (!matches) {
      return NextResponse.json({ error: "Mevcut şifre hatalı" }, { status: 400 })
    }
    if (newPassword === parent.studentTcNumber) {
      return NextResponse.json({ error: "Yeni şifre TC Kimlik numarası olamaz" }, { status: 400 })
    }

    await prisma.parent.update({
      where: { id: parent.id },
      data: {
        password: await bcrypt.hash(newPassword, 10),
        isFirstLogin: false,
        mustChangePassword: false,
      },
    })

    return NextResponse.json({ success: true, message: "Şifreniz başarıyla değiştirildi" })
  } catch (error) {
    console.error("Error changing parent password:", error)
    return NextResponse.json({ error: "Şifre değiştirilirken bir hata oluştu" }, { status: 500 })
  }
}
