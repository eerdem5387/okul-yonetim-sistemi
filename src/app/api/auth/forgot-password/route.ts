import { NextResponse } from "next/server"

/**
 * Kendi kendine şifre sıfırlama kapalıdır: TC kimlik numarası gizli bir bilgi olmadığı için yalnızca
 * TC ile sıfırlama, hesabın başkasınca ele geçirilmesine izin veriyordu. Geçici şifreyi okul idaresi
 * üretir (bkz. /api/auth/admin-reset-password). Uç, mağazadaki eski uygulama sürümleri doğru mesajı
 * gösterebilsin diye duruyor; hiçbir kaydı okumaz ve değiştirmez.
 */
export async function POST() {
  return NextResponse.json(
    { error: "Şifrenizi yenilemek için okul idaresine başvurun. Size geçici bir şifre verilecektir." },
    { status: 403 }
  )
}
