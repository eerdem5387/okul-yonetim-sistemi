import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkActivityAccess } from "@/lib/access-control"
import { generatePDF } from "@/lib/pdf-generator"
import { buildLanguageCertificateHTML } from "@/lib/certificates/dil-egitimi-katilim"
import { buildFenCertificateHTML } from "@/lib/certificates/ingilizce-fen-sertifika"
import { buildMatematikCertificateHTML } from "@/lib/certificates/ingilizce-matematik-sertifika"
import { buildRobotikCertificateHTML } from "@/lib/certificates/robotik-sertifika"
import { buildYapayZekaCertificateHTML } from "@/lib/certificates/yapay-zeka-sertifika"
import { buildGeziCertificateHTML } from "@/lib/certificates/gezi-katilim"
import { buildGorselSanatlarEgitimCertificateHTML } from "@/lib/certificates/gorsel-sanatlar-egitim"
import { buildGorselSanatlarEtkinlikCertificateHTML } from "@/lib/certificates/gorsel-sanatlar-etkinlik"
import { buildMuzikEgitimCertificateHTML } from "@/lib/certificates/muzik-egitim"
import { buildMuzikEserIcraCertificateHTML } from "@/lib/certificates/muzik-eser-icra"
import { buildGastronomiEgitimCertificateHTML } from "@/lib/certificates/gastronomi-egitim"
import { buildGastronomiEtkinlikCertificateHTML } from "@/lib/certificates/gastronomi-etkinlik"
import { buildBasketbolEgitimCertificateHTML } from "@/lib/certificates/basketbol-egitim"
import { buildBedenEgitimCertificateHTML } from "@/lib/certificates/beden-egitim"
import { buildHentbolEgitimCertificateHTML } from "@/lib/certificates/hentbol-egitim"
import { buildVoleybolEgitimCertificateHTML } from "@/lib/certificates/voleybol-egitim"
import { buildTurnuvaKatilimCertificateHTML } from "@/lib/certificates/turnuva-katilim"
import { buildTurnuvaBasariCertificateHTML } from "@/lib/certificates/turnuva-basari"
import { buildProjeKatilimCertificateHTML } from "@/lib/certificates/proje-katilim"
import { buildKulupProgramiCertificateHTML } from "@/lib/certificates/kulup-programi"
import { describeProgrammeDuration } from "@/lib/certificates/duration"
import { asciiFileSlug, splitCertificatesToZip } from "@/lib/certificates/split"
import { getSubtypeConfig, type ActivityMainType } from "@/lib/activity-types-config"

export const maxDuration = 60

/**
 * GET /api/activity-events/[id]/pdf
 *
 * Sertifikalar her zaman öğrenci başınadır: bir sayfada yalnızca bir öğrencinin adı bulunur.
 *   ?participantId=…  → yalnızca o öğrencinin sertifikası (tek PDF)
 *   ?format=zip       → her öğrenci için ayrı PDF dosyası, tek ZIP içinde (toplu indirme)
 *   (varsayılan)      → tüm öğrencilerin ayrı sertifika sayfaları tek PDF'te (önizleme / mobil)
 *   ?kind=achievement → turnuva başarı belgesi (yalnızca derece girilmiş öğrenciler)
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { hasAccess } = await checkActivityAccess(request)
  if (!hasAccess) {
    return NextResponse.json({ error: "Yetkisiz erişim" }, { status: 403 })
  }

  try {
    const { id } = await context.params

    const event = await prisma.activityEvent.findUnique({
      where: { id },
      include: {
        teacher: { select: { firstName: true, lastName: true } },
        participants: {
          orderBy: { createdAt: "asc" },
          include: {
            student: { select: { firstName: true, lastName: true, tcNumber: true, grade: true } },
          },
        },
      },
    })

    if (!event) {
      return NextResponse.json({ error: "Faaliyet bulunamadı" }, { status: 404 })
    }

    const search = request.nextUrl.searchParams
    const pdfKind = search.get("kind")
    const participantId = search.get("participantId")
    const asZip = search.get("format") === "zip" && !participantId

    const selected = participantId ? event.participants.filter((p) => p.id === participantId) : event.participants
    if (participantId && selected.length === 0) {
      return NextResponse.json({ error: "Katılımcı bulunamadı" }, { status: 404 })
    }

    const meta = (event.metadata as Record<string, unknown> | null) ?? {}
    const teacherName = `${event.teacher.firstName} ${event.teacher.lastName}`.trim()
    const startDate = event.startDate.toISOString()
    const endDate = event.endDate.toISOString()
    const createdAt = event.createdAt.toISOString()
    const programmeDuration = describeProgrammeDuration({
      mainType: event.mainType,
      subtype: event.subtype,
      startDate,
      endDate,
      durationHours: event.durationHours,
      durationDays: event.durationDays,
      durationMonths: event.durationMonths,
      durationYears: event.durationYears,
    })

    const isAchievement = event.certificateType === "TURNUVA_KATILIM" && pdfKind === "achievement"
    const totalTournament = (() => {
      const raw = meta.tournamentTotalParticipants
      return typeof raw === "number" ? raw : parseInt(String(raw ?? ""), 10) || 0
    })()

    // Sertifikası üretilecek öğrenciler (sıra = PDF'teki sıra = ZIP'teki dosyalar)
    const included = isAchievement ? selected.filter((p) => (p.tournamentPlacement ?? "").trim()) : selected
    if (isAchievement) {
      if (totalTournament < 1) {
        return NextResponse.json({ error: "Toplam yarışmacı sayısı kayıtta yok veya geçersiz" }, { status: 400 })
      }
      if (!included.length) {
        return NextResponse.json({ error: "Derece girilmiş katılımcı yok" }, { status: 400 })
      }
    }
    if (!included.length) {
      return NextResponse.json({ error: "Bu faaliyette sertifika üretilecek katılımcı yok" }, { status: 400 })
    }

    const base = (p: (typeof included)[number]) => ({
      firstName: p.student.firstName,
      lastName: p.student.lastName,
      tcNumber: p.student.tcNumber,
      grade: p.student.grade,
    })
    const people = included.map(base)
    const scored = included.map((p) => ({ ...base(p), score: p.score ?? 0 }))
    const creations = included.map((p) => ({
      ...base(p),
      artworkDescription: p.artworkDescription ?? "",
      participationPhotoUrl: p.participationPhotoUrl ?? "",
    }))
    const education = {
      title: event.title,
      educationDescription: event.description || event.title,
      startDate,
      endDate,
      teacherName,
      organizerName: event.organizerName,
      createdAt,
      programmeDuration,
    }
    const annual = { title: event.title, startDate, endDate, teacherName, organizerName: event.organizerName, createdAt, programmeDuration }
    const creation = { title: event.title, startDate, endDate, teacherName, createdAt, participants: creations }

    let html: string
    switch (event.certificateType) {
      case "TURNUVA_KATILIM":
        html = isAchievement
          ? buildTurnuvaBasariCertificateHTML({
              tournamentTitle: event.title,
              tournamentDescription: event.description || event.title,
              totalParticipants: totalTournament,
              startDate,
              endDate,
              teacherName,
              createdAt,
              participants: included.map((p) => ({ ...base(p), placement: (p.tournamentPlacement ?? "").trim() })),
            })
          : buildTurnuvaKatilimCertificateHTML({
              tournamentTitle: event.title,
              tournamentDescription: event.description || event.title,
              startDate,
              endDate,
              teacherName,
              createdAt,
              participants: people,
            })
        break
      case "DIL_EGITIMI_KATILIM":
        html = buildLanguageCertificateHTML({
          ...education,
          participants: included.map((p) => ({ ...base(p), score: p.score ?? 0, languageLevel: p.languageLevel ?? "A1" })),
        })
        break
      case "INGILIZCE_FEN_SERTIFIKA":
        html = buildFenCertificateHTML({ ...education, participants: scored })
        break
      case "INGILIZCE_MATEMATIK_SERTIFIKA":
        html = buildMatematikCertificateHTML({ ...education, participants: scored })
        break
      case "ROBOTIK_SERTIFIKA":
        html = buildRobotikCertificateHTML({ ...education, participants: scored })
        break
      case "YAPAY_ZEKA_SERTIFIKA":
        html = buildYapayZekaCertificateHTML({ ...education, participants: scored })
        break
      case "BASKETBOL_EGITIM":
        html = buildBasketbolEgitimCertificateHTML({ ...education, participants: scored })
        break
      case "BEDEN_EGITIMI_EGITIM":
        html = buildBedenEgitimCertificateHTML({ ...education, participants: scored })
        break
      case "HENTBOL_EGITIM":
        html = buildHentbolEgitimCertificateHTML({ ...education, participants: scored })
        break
      case "VOLEYBOL_EGITIM":
        html = buildVoleybolEgitimCertificateHTML({ ...education, participants: scored })
        break
      case "GEZI_KATILIM":
        html = buildGeziCertificateHTML({
          title: event.title,
          description: event.description || event.title,
          startDate,
          endDate,
          teacherName,
          createdAt,
          programmeDuration,
          participants: people,
        })
        break
      case "GORSEL_SANATLAR_EGITIM":
        html = buildGorselSanatlarEgitimCertificateHTML({
          title: event.title,
          description: event.description || event.title,
          startDate,
          endDate,
          teacherName,
          organizerName: event.organizerName,
          createdAt,
          numberOfArtworks: typeof meta.numberOfArtworks === "number" ? meta.numberOfArtworks : parseInt(String(meta.numberOfArtworks ?? ""), 10) || 0,
          vicePrincipalName: typeof meta.vicePrincipalName === "string" ? meta.vicePrincipalName : "",
          // Tek öğrencinin sertifikasında da faaliyetin gerçek katılımcı sayısı yazılır
          totalParticipants: event.participants.length,
          programmeDuration,
          participants: people,
        })
        break
      case "GORSEL_SANATLAR_ETKINLIK":
        html = buildGorselSanatlarEtkinlikCertificateHTML(creation)
        break
      case "MUZIK_ESER_ICRA":
        html = buildMuzikEserIcraCertificateHTML(creation)
        break
      case "GASTRONOMI_ETKINLIK":
        html = buildGastronomiEtkinlikCertificateHTML(creation)
        break
      case "MUZIK_EGITIM":
        html = buildMuzikEgitimCertificateHTML({ ...annual, participants: people })
        break
      case "GASTRONOMI_EGITIM":
        html = buildGastronomiEgitimCertificateHTML({ ...annual, participants: people })
        break
      case "PROJE_KATILIM":
        html = buildProjeKatilimCertificateHTML({
          projectTitle: event.title,
          projectDescription: event.description || event.title,
          startDate,
          endDate,
          teacherName,
          achievementLevel:
            typeof meta.projectAchievementLevel === "string" && meta.projectAchievementLevel.trim()
              ? meta.projectAchievementLevel.trim()
              : "—",
          createdAt,
          participants: included.map((p) => ({ ...base(p), projectRole: p.projectRole ?? null })),
        })
        break
      case "KULUP_PROGRAMI": {
        const cfg = getSubtypeConfig(event.mainType as ActivityMainType, event.subtype ?? "")
        html = buildKulupProgramiCertificateHTML({
          ...annual,
          programmeName: cfg?.programmeName ?? event.title,
          participants: people,
        })
        break
      }
      default:
        return NextResponse.json({ error: "Bu sertifika tipi için PDF şablonu henüz tanımlı değil" }, { status: 400 })
    }

    const pdfBytes = Buffer.from(
      await generatePDF(html, {
        format: "A4",
        margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
        disableGlobalLogo: true,
      })
    )

    const safeTitle = asciiFileSlug(event.title).toLowerCase().slice(0, 40)
    const kindSuffix =
      event.certificateType === "TURNUVA_KATILIM" ? (isAchievement ? "-basari" : "-katilim") : ""

    if (asZip) {
      const names = included.map((p) => `${p.student.firstName} ${p.student.lastName}`.trim())
      const zip = await splitCertificatesToZip(html, pdfBytes, names, isAchievement ? "basari-belgesi" : "sertifika")
      return new NextResponse(Buffer.from(zip), {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="sertifikalar-${safeTitle}${kindSuffix}.zip"`,
          "Cache-Control": "no-store",
        },
      })
    }

    const filename = participantId
      ? `${asciiFileSlug(`${selected[0].student.firstName} ${selected[0].student.lastName}`)}-${safeTitle}${kindSuffix}.pdf`
      : `sertifika-${safeTitle}-${id.slice(0, 8)}${kindSuffix}.pdf`
    return new NextResponse(pdfBytes, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("GET /api/activity-events/[id]/pdf error:", error)
    return NextResponse.json({ error: "PDF oluşturulurken hata oluştu" }, { status: 500 })
  }
}
