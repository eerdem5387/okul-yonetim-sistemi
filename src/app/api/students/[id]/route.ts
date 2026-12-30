import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getBookPeriodLabel, getRenewalTargetYear } from "@/lib/academic-year-contract-server"
import {
    getRenewalTargetContext,
    normalizeRegistrationStatusOverride,
    registrationStatusText,
    registrationStatusTextToOverride,
} from "@/lib/student-registration-meta"
import {
    BOOK_FIELDS_SELECT,
    bookStatusData,
    isStudentBookReceived,
    syncBookStatusToRenewal,
    withBookStatus,
} from "@/lib/student-book-payment"
import { requireStaff, requireStaffAccess } from "@/lib/auth/api-guard"
import { canEditTuitionFees } from "@/lib/students/tuition-access"
import { FEE_QUOTE_FIELDS, parseFeeInput } from "@/lib/students/fee-quote"
import { normalizeTcInput, parseBirthDateInput } from "@/lib/students/student-input"
import { syncPreEnrollmentFlagsSafe } from "@/lib/pre-enrollment"

const TC_TAKEN_MESSAGE =
    "Bu TC numarası başka bir öğrenciye ait! Lütfen farklı bir TC numarası deneyin veya önce diğer öğrencinin TC numarasını değiştirin."

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireStaff(request)
    if (!auth.ok) return auth.response
    try {
        const params = await context.params
        const { searchParams } = new URL(request.url)
        const format = searchParams.get("format") // "legacy" veya null

        const row = await prisma.student.findUnique({
            where: { id: params.id }
        })

        if (!row) {
            return NextResponse.json({ error: "Öğrenci bulunamadı." }, { status: 404 })
        }
        const student = withBookStatus(row, await getBookPeriodLabel())

        // ?format=legacy → doğrudan öğrenci nesnesi (kayıt yenileme ekranları kullanıyor)
        if (format === "legacy") {
            return NextResponse.json(student)
        }

        return NextResponse.json({ student })
    } catch (error) {
        console.error("Error fetching student:", error)
        return NextResponse.json({ error: "Öğrenci yüklenemedi." }, { status: 500 })
    }
}

export async function PUT(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireStaffAccess(request, { module: "students", action: "edit" }, { module: "registrations", action: "edit" })
    if (!auth.ok) return auth.response
    const actor = auth.value
    try {
        const params = await context.params
        const body = await request.json()
        const {
            firstName, lastName, tcNumber, birthDate, grade, address,
            motherName, motherTc, motherPhone, motherAddress, motherOccupation,
            fatherName, fatherTc, fatherPhone, fatherAddress, fatherOccupation,
            motherDeceased, fatherDeceased,
            registrationStatusOverride,
            bookPaymentPaid,
        } = body

        const current = await prisma.student.findUnique({
            where: { id: params.id },
            select: { id: true, tcNumber: true, ...BOOK_FIELDS_SELECT },
        })
        if (!current) {
            return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 })
        }

        // Sadece tanımlı (undefined olmayan) alanları güncelle
        const updateData: Record<string, unknown> = {}
        if (firstName !== undefined) updateData.firstName = firstName
        if (lastName !== undefined) updateData.lastName = lastName
        if (grade !== undefined) updateData.grade = grade
        if (address !== undefined) updateData.address = address
        // İsteğe bağlı alanlar; boş bırakılırsa silinir
        if (body.phone !== undefined) updateData.phone = String(body.phone ?? "").trim() || null
        if (body.email !== undefined) updateData.email = String(body.email ?? "").trim() || null
        if (motherName !== undefined) updateData.motherName = motherName
        if (motherTc !== undefined) updateData.motherTc = motherTc
        if (motherPhone !== undefined) updateData.motherPhone = motherPhone
        if (motherAddress !== undefined) updateData.motherAddress = motherAddress
        if (motherOccupation !== undefined) updateData.motherOccupation = motherOccupation
        if (fatherName !== undefined) updateData.fatherName = fatherName
        if (fatherTc !== undefined) updateData.fatherTc = fatherTc
        if (fatherPhone !== undefined) updateData.fatherPhone = fatherPhone
        if (fatherAddress !== undefined) updateData.fatherAddress = fatherAddress
        if (fatherOccupation !== undefined) updateData.fatherOccupation = fatherOccupation
        if (typeof motherDeceased === "boolean") updateData.motherDeceased = motherDeceased
        if (typeof fatherDeceased === "boolean") updateData.fatherDeceased = fatherDeceased

        // TC: yalnızca gerçekten değişiyorsa doğrula ve yaz. Boş gelirse mevcut TC korunur.
        if (tcNumber !== undefined && tcNumber !== null && String(tcNumber).trim() !== "") {
            const rawTc = String(tcNumber).trim()
            const normalizedTc = normalizeTcInput(rawTc)
            const unchanged = rawTc === current.tcNumber || normalizedTc === current.tcNumber
            if (!unchanged) {
                if (normalizedTc.length !== 11) {
                    return NextResponse.json(
                        { error: "TC Kimlik No 11 haneli olmalı ve yalnızca rakamlardan oluşmalıdır." },
                        { status: 400 }
                    )
                }
                const owner = await prisma.student.findUnique({
                    where: { tcNumber: normalizedTc },
                    select: { id: true, firstName: true, lastName: true },
                })
                if (owner && owner.id !== params.id) {
                    // Eskiden bu durumda kayıtlar "birleştirilip" bu öğrenci siliniyordu; yoklama, sınav,
                    // görüş gibi veriler kayboluyordu. Artık hiçbir şey silinmez, işlem reddedilir.
                    return NextResponse.json({
                        error: `${TC_TAKEN_MESSAGE} (Kayıtlı öğrenci: ${owner.firstName} ${owner.lastName})`,
                        code: "TC_NUMBER_EXISTS",
                    }, { status: 409 })
                }
                updateData.tcNumber = normalizedTc
            }
        }

        // Ücretler yalnızca kurucu ve sistem yöneticisi tarafından güncellenebilir.
        // Yetkisi olmayan kullanıcıdan gelen değerler yok sayılır; mevcut değerler korunur.
        if (canEditTuitionFees(actor.department, actor.staffId)) {
            // Veliye gösterilen ve sözleşmede kullanılan üç ücret
            for (const { key, label } of FEE_QUOTE_FIELDS) {
                if (body[key] === undefined) continue
                const fee = parseFeeInput(body[key])
                if (fee === undefined) {
                    return NextResponse.json(
                        { error: `${label}: geçerli bir tutar yazın (ör. 425.000).` },
                        { status: 400 }
                    )
                }
                updateData[key] = fee
            }
        }

        if (birthDate !== undefined && birthDate !== null && String(birthDate).trim() !== "") {
            const parsed = parseBirthDateInput(birthDate)
            if (!parsed) {
                return NextResponse.json(
                    { error: "Geçerli bir doğum tarihi girin (GG.AA.YYYY).", code: "INVALID_BIRTH_DATE" },
                    { status: 400 }
                )
            }
            updateData.birthDate = parsed
        }

        // Kitap: yalnızca gerçekten değişiyorsa yazılır; form her kayıtta gönderdiği için aksi halde
        // önceki dönemin "Aldı" kaydı, başka bir alan düzeltilirken ezilirdi.
        const bookPeriodLabel = await getBookPeriodLabel()
        let bookChangedTo: boolean | null = null
        if (bookPaymentPaid !== undefined) {
            const received = bookPaymentPaid === true || bookPaymentPaid === "true"
            if (received !== isStudentBookReceived(current, bookPeriodLabel)) {
                bookChangedTo = received
                Object.assign(updateData, bookStatusData(received, bookPeriodLabel, current))
            }
        }

        // Kayıt durumu: form her kayıtta gönderir. Yalnızca gerçekten değişiyorsa elle verilmiş sayılır;
        // aksi halde başka bir alan düzeltilirken "Kaydı yenilenmedi" sabitlenir ve sözleşmenin önüne geçerdi.
        let statusChanged = false
        if (registrationStatusOverride !== undefined) {
            const status = normalizeRegistrationStatusOverride(registrationStatusOverride)
            if (!status) {
                return NextResponse.json(
                    {
                        error:
                            "Geçersiz kayıt durumu. new_registration, renewed veya not_renewed olmalı.",
                    },
                    { status: 400 }
                )
            }
            const ctx = await getRenewalTargetContext(prisma)
            const currentStatus = registrationStatusTextToOverride(
                registrationStatusText(
                    ctx.target,
                    params.id,
                    ctx.renewedStudentIds,
                    ctx.newRegistrationStudentIds,
                    ctx.futureYearOnlyNewRegistrationStudentIds
                )
            )
            if (status !== currentStatus) {
                const target = await getRenewalTargetYear()
                if (!target) {
                    return NextResponse.json(
                        {
                            error:
                                "Kayıt yenileme dönemi açık değil. Ayarlar’dan dönemi açmadan kayıt durumu güncellenemez.",
                        },
                        { status: 400 }
                    )
                }
                statusChanged = true
                updateData.registrationStatusOverride = status
                updateData.registrationStatusPeriodLabel = target.label
            }
        }

        // Hiçbir alan değişmiyorsa mevcut kaydı döndür (ör. yalnızca TC'si aynı gönderilen istek)
        if (Object.keys(updateData).length === 0) {
            const unchangedStudent = await prisma.student.findUnique({ where: { id: params.id } })
            return NextResponse.json({
                student: unchangedStudent && withBookStatus(unchangedStudent, bookPeriodLabel),
            })
        }

        const updated = await prisma.$transaction(async (tx) => {
            const row = await tx.student.update({
                where: { id: params.id },
                data: updateData
            })
            if (bookChangedTo !== null) {
                await syncBookStatusToRenewal(tx, params.id, bookChangedTo, bookPeriodLabel)
            }
            return row
        })
        const student = withBookStatus(updated, bookPeriodLabel)

        // Elle verilen kayıt durumu (örn. sonraki yıl "yeni kayıt") ön kayıt bayrağını etkiler
        if (statusChanged) await syncPreEnrollmentFlagsSafe()

        return NextResponse.json({ student })
    } catch (error) {
        console.error("Error updating student:", error)
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return NextResponse.json({
                error: TC_TAKEN_MESSAGE,
                code: "TC_NUMBER_EXISTS"
            }, { status: 409 })
        }
        return NextResponse.json({ error: "Öğrenci güncellenemedi." }, { status: 500 })
    }
}

/**
 * Öğrenci silme. Öğrenciye bağlı herhangi bir kayıt (sözleşme, yoklama, sınav, görüş, sınıf, kulüp, veli bağı …)
 * varsa silme reddedilir — veritabanındaki "cascade" kuralı bunları da sileceği için.
 */
export async function DELETE(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await requireStaffAccess(request, { module: "students", action: "delete" })
    if (!auth.ok) return auth.response
    try {
        const params = await context.params
        const student = await prisma.student.findUnique({
            where: { id: params.id },
            select: {
                id: true,
                _count: {
                    select: {
                        clubSelections: true,
                        clubMembershipRequests: true,
                        clubDemandRequests: true,
                        clubGroupMemberships: true,
                        clubScheduleExclusions: true,
                        studyGroupMemberships: true,
                        newRegistrations: true,
                        renewals: true,
                        uniformContracts: true,
                        mealContracts: true,
                        serviceContracts: true,
                        bookContracts: true,
                        activities: true,
                        activityParticipants: true,
                        parentMeetings: true,
                        classAssignments: true,
                        parents: true,
                        homeworkAssignments: true,
                        attendances: true,
                        examResults: true,
                        examScanBatchItems: true,
                        comments: true,
                    },
                },
            },
        })

        if (!student) {
            return NextResponse.json({ error: "Öğrenci bulunamadı" }, { status: 404 })
        }

        const linkedRecordCount = Object.values(student._count).reduce((sum, n) => sum + n, 0)
        if (linkedRecordCount > 0) {
            return NextResponse.json({
                error:
                    "Bu öğrenciye bağlı kayıtlar (sözleşme, ödeme, yoklama, sınav, veli vb.) bulunduğu için kalıcı olarak silinemez. Okuldan ayrıldıysa «Ayrıldı olarak işaretle» seçeneğini kullanın; geçmiş kayıtlar korunur.",
                code: "STUDENT_HAS_RECORDS",
                linkedRecordCount,
            }, { status: 409 })
        }

        await prisma.student.delete({
            where: { id: params.id }
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error("Error deleting student:", error)
        return NextResponse.json({ error: "Öğrenci silinemedi." }, { status: 500 })
    }
}
