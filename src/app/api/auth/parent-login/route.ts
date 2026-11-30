import { NextRequest, NextResponse } from "next/server"
import { createParentSessionToken } from "@/lib/auth/session-token"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcrypt"
import { clearLoginAttempts, consumeLoginAttempt } from "@/lib/auth/login-throttle"

/**
 * POST /api/auth/parent-login
 * Veli girişi (Öğrenci TC Kimlik No + Şifre)
 * 
 * Body:
 * - studentTcNumber: string (Öğrencinin TC Kimlik No)
 * - password: string (Şifre - İlk girişte öğrenci TC No)
 * 
 * İlk Giriş: password null ise, öğrenci TC No ile giriş yapılır
 * Sonraki Girişler: Şifre kontrolü yapılır
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { studentTcNumber, password } = body

    // Validasyon
    if (typeof studentTcNumber !== "string" || typeof password !== "string" || !studentTcNumber || !password) {
      return NextResponse.json(
        { error: "Öğrenci TC Kimlik No ve şifre gereklidir" },
        { status: 400 }
      )
    }

    const throttled = await consumeLoginAttempt("parent", studentTcNumber)
    if (throttled) return throttled

    // Önce öğrenciyi bul (anne-baba bilgileri de dahil)
    const student = await prisma.student.findUnique({
      where: { tcNumber: studentTcNumber },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        grade: true,
        tcNumber: true,
        motherName: true,
        motherTc: true,
        motherPhone: true,
        fatherName: true,
        fatherTc: true,
        fatherPhone: true,
      },
    })

    if (!student) {
      return NextResponse.json(
        { error: "Öğrenci kaydı bulunamadı" },
        { status: 404 }
      )
    }

    // Veli hesabını bul (öğrenci TC bazlı)
    const parent = await prisma.parent.findUnique({
      where: { studentTcNumber },
      include: {
        students: {
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                grade: true,
                tcNumber: true,
              },
            },
          },
        },
      },
    })

    if (!parent) {
      // Veli hesabı yoksa otomatik oluştur
      try {
        const newParent = await prisma.parent.create({
          data: {
            studentTcNumber: student.tcNumber,
            isActive: true,
          },
          include: {
            students: {
              include: {
                student: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    grade: true,
                    tcNumber: true,
                  },
                },
              },
            },
          },
        })
        
        // Anne ve baba bilgilerini ekle
        if (student.motherName && student.motherTc) {
          await prisma.parentStudent.create({
            data: {
              parentId: newParent.id,
              studentId: student.id,
              relation: "ANNE",
              parentName: student.motherName,
              parentTcNumber: student.motherTc,
              parentPhone: student.motherPhone || undefined,
            },
          })
        }
        
        if (student.fatherTc && student.fatherName) {
          await prisma.parentStudent.create({
            data: {
              parentId: newParent.id,
              studentId: student.id,
              relation: "BABA",
              parentName: student.fatherName,
              parentTcNumber: student.fatherTc,
              parentPhone: student.fatherPhone || undefined,
            },
          })
        }
        
        // Yeni oluşturulan veli hesabı ile devam et
        const updatedParent = await prisma.parent.findUnique({
          where: { id: newParent.id },
          include: {
            students: {
              include: {
                student: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    grade: true,
                    tcNumber: true,
                  },
                },
              },
            },
          },
        })
        
        if (!updatedParent) {
          return NextResponse.json(
            { error: "Veli hesabı oluşturulamadı" },
            { status: 500 }
          )
        }
        
        // Şifre kontrolü (yeni hesap, password null olmalı)
        const isValidPassword = password === studentTcNumber
        
        if (!isValidPassword) {
          return NextResponse.json(
            { error: "Öğrenci TC Kimlik No veya şifre hatalı" },
            { status: 401 }
          )
        }
        
        await clearLoginAttempts("parent", studentTcNumber)

        // Son giriş tarihini güncelle
        await prisma.parent.update({
          where: { id: updatedParent.id },
          data: { lastLoginAt: new Date() },
        })
        
        // Token oluştur
        const token = createParentSessionToken(updatedParent.id)
        
        // Response
        const parentsInfo = updatedParent.students.map((ps) => ({
          name: ps.parentName,
          tcNumber: ps.parentTcNumber,
          phone: ps.parentPhone,
          email: ps.parentEmail,
          relation: ps.relation,
        }))
        
        return NextResponse.json({
          success: true,
          token,
          parent: {
            id: updatedParent.id,
            studentTcNumber: updatedParent.studentTcNumber,
            isFirstLogin: updatedParent.isFirstLogin,
            mustChangePassword: updatedParent.mustChangePassword,
            parents: parentsInfo,
            student: student,
          },
        })
      } catch (createError) {
        console.error(`[Parent Login] Veli hesabı oluşturma hatası:`, createError)
      return NextResponse.json(
          { error: "Veli hesabı bulunamadı ve oluşturulamadı" },
        { status: 404 }
      )
      }
    }

    // Aktif kontrol
    if (!parent.isActive) {
      return NextResponse.json(
        { error: "Hesap aktif değil. Lütfen okul idaresi ile iletişime geçin." },
        { status: 403 }
      )
    }

    // Şifre kontrolü
    let isValidPassword = false

    // Trim yaparak karşılaştırma yap
    const trimmedPassword = password?.trim() || ""
    const trimmedStudentTc = studentTcNumber?.trim() || ""


    if (!parent.password) {
      // İlk giriş: Öğrenci TC No ile giriş
      isValidPassword = trimmedPassword === trimmedStudentTc
    } else {
      // Sonraki girişler: Şifre kontrolü
      try {
        isValidPassword = await bcrypt.compare(trimmedPassword, parent.password)
      } catch (bcryptError) {
        console.error(`[Parent Login] Bcrypt hatası:`, bcryptError)
        isValidPassword = false
      }
    }

    if (!isValidPassword) {
      return NextResponse.json(
        { error: "Öğrenci TC Kimlik No veya şifre hatalı" },
        { status: 401 }
      )
    }

    await clearLoginAttempts("parent", studentTcNumber)

    // Silinip okul tarafından yeniden açılan hesap: veli bağlantıları öğrenci kaydından kurulur
    if (parent.students.length === 0) {
      const links = [
        { relation: "ANNE" as const, name: student.motherName, tc: student.motherTc, phone: student.motherPhone },
        { relation: "BABA" as const, name: student.fatherName, tc: student.fatherTc, phone: student.fatherPhone },
      ].filter((l) => l.name && l.tc)
      await prisma.parentStudent.createMany({
        data: links.map((l) => ({
          parentId: parent.id,
          studentId: student.id,
          relation: l.relation,
          parentName: l.name,
          parentTcNumber: l.tc,
          parentPhone: l.phone || undefined,
        })),
        skipDuplicates: true,
      })
    }

    // Son giriş tarihini güncelle
    await prisma.parent.update({
      where: { id: parent.id },
      data: { lastLoginAt: new Date() },
    })

    // Token oluştur (basit token sistemi - mevcut pattern)
    const token = createParentSessionToken(parent.id)

    // Response (Velilerin bilgileri)
    const parentsInfo = parent.students.map((ps) => ({
      name: ps.parentName,
      tcNumber: ps.parentTcNumber,
      phone: ps.parentPhone,
      email: ps.parentEmail,
      relation: ps.relation,
    }))

    // Response
    return NextResponse.json({
      success: true,
      token,
      parent: {
        id: parent.id,
        studentTcNumber: parent.studentTcNumber,
        isFirstLogin: parent.isFirstLogin,
        mustChangePassword: parent.mustChangePassword,
        parents: parentsInfo, // Anne, Baba, Vasi bilgileri
        student: student, // Öğrenci bilgisi (direkt student'tan alınıyor)
      },
    })
  } catch (error) {
    console.error("Error in parent login:", error)
    return NextResponse.json(
      { error: "Giriş işlemi sırasında bir hata oluştu" },
      { status: 500 }
    )
  }
}

