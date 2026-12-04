import { NextRequest, NextResponse } from "next/server"
import { createIbViewerSessionToken } from "@/lib/auth/session-token"
import { clearLoginAttempts, consumeLoginAttempt } from "@/lib/auth/login-throttle"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcrypt"

/** Kullanıcı bulunamadığında da bcrypt çalışsın diye sabit hash: yanıt süresi kullanıcı adını ele vermesin. */
const DUMMY_HASH = "$2b$10$dypfRse/9YMAZVmlBqjcm.H7sxYeukCDazhQOxVgOpZh8QQh0LOma"

const INVALID_CREDENTIALS = "Kullanıcı adı veya şifre hatalı"

// POST - IB Viewer login
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const username = typeof body?.username === "string" ? body.username.trim() : ""
    const password = typeof body?.password === "string" ? body.password : ""

    if (!username || !password) {
      return NextResponse.json({ error: "Kullanıcı adı ve şifre gereklidir" }, { status: 400 })
    }

    // Kaba kuvvet koruması: aynı kullanıcı adı için 15 dk'da en fazla 10 deneme
    const throttled = await consumeLoginAttempt("ib_viewer", username)
    if (throttled) return throttled

    const viewer = await prisma.iBViewer.findUnique({ where: { username } })

    const isValidPassword = await bcrypt.compare(password, viewer?.password ?? DUMMY_HASH)
    if (!viewer || !isValidPassword) {
      return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 })
    }

    // Hesabın pasif olduğu yalnızca doğru şifreyle söylenir (kullanıcı adı taraması önlenir)
    if (!viewer.isActive) {
      return NextResponse.json({ error: "Bu hesap devre dışı bırakılmış" }, { status: 403 })
    }

    await clearLoginAttempts("ib_viewer", username)

    await prisma.iBViewer.update({
      where: { id: viewer.id },
      data: { lastLoginAt: new Date() },
    })

    // HMAC-SHA256 imzalı, 24 saat geçerli oturum token'ı
    const token = createIbViewerSessionToken(viewer.id)

    return NextResponse.json({
      success: true,
      token,
      viewer: {
        id: viewer.id,
        username: viewer.username,
        fullName: viewer.fullName,
        email: viewer.email,
        organization: viewer.organization,
      },
    })
  } catch (error) {
    console.error("IB Viewer login error:", error)
    return NextResponse.json({ error: "Giriş yapılırken bir hata oluştu" }, { status: 500 })
  }
}
