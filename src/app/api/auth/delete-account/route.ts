import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcrypt"
import crypto from "crypto"
import { prisma } from "@/lib/prisma"
import { eraseParentAccount, eraseStaffAccount } from "@/lib/auth/erase-account"
import { clearLoginAttempts, consumeLoginAttempt } from "@/lib/auth/login-throttle"
import { verifySessionToken } from "@/lib/auth/session-token"

/**
 * Giriş yapmış kullanıcının kendi hesabını kapatır.
 * Hesaba bağlı kişisel veriler silinir; okulun tutmak zorunda olduğu kayıtlar kalır.
 */
export async function POST(request: NextRequest) {
  try {
    const header = request.headers.get("authorization") ?? ""
    const token = header.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!token) {
      return NextResponse.json({ error: "Oturumunuz sona erdi. Tekrar giriş yapın." }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const password = typeof body.password === "string" ? body.password : ""
    if (!password) {
      return NextResponse.json({ error: "Hesabı kapatmak için şifrenizi girin." }, { status: 400 })
    }

    const lockedPassword = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10)

    const verified = verifySessionToken(token)
    if (!verified || verified.kind === "ib_viewer") {
      return NextResponse.json({ error: "Oturumunuz sona erdi. Tekrar giriş yapın." }, { status: 401 })
    }

    if (verified.kind === "parent") {
      const parentId = verified.subjectId
      const parent = await prisma.parent.findUnique({ where: { id: parentId } })
      if (!parent || !parent.isActive) {
        return NextResponse.json({ error: "Hesap bulunamadı veya zaten kapalı." }, { status: 404 })
      }
      const throttled = await consumeLoginAttempt("parent", parent.studentTcNumber)
      if (throttled) return throttled
      const matches = parent.password
        ? await bcrypt.compare(password, parent.password)
        : password === parent.studentTcNumber
      if (!matches) {
        return NextResponse.json({ error: "Şifre hatalı. Hesap kapatılmadı." }, { status: 401 })
      }
      await clearLoginAttempts("parent", parent.studentTcNumber)
      await eraseParentAccount(parent.id, lockedPassword)
      return NextResponse.json({
        success: true,
        message: "Hesabınız, mesajlarınız ve bildirim kayıtlarınız silindi. Öğrencinin okul kayıtları yasal süre boyunca saklanır.",
      })
    }

    const staff = await prisma.staff.findUnique({ where: { id: verified.subjectId } })
    if (!staff || !staff.isActive) {
      return NextResponse.json({ error: "Hesap bulunamadı veya zaten kapalı." }, { status: 404 })
    }
    const throttled = await consumeLoginAttempt("staff", staff.tcNumber)
    if (throttled) return throttled
    const matches = staff.password
      ? await bcrypt.compare(password, staff.password)
      : password === staff.tcNumber
    if (!matches) {
      return NextResponse.json({ error: "Şifre hatalı. Hesap kapatılmadı." }, { status: 401 })
    }
    await clearLoginAttempts("staff", staff.tcNumber)
    await eraseStaffAccount(staff.id, lockedPassword)
    return NextResponse.json({
      success: true,
      message: "Hesabınız silindi. Özlük ve okul kayıtları yasal süre boyunca saklanır.",
    })
  } catch (error) {
    console.error("delete-account", error)
    return NextResponse.json(
      { error: "Hesap kapatılırken bir sorun oluştu. Tekrar deneyin." },
      { status: 500 }
    )
  }
}
