import puppeteer from 'puppeteer-core'
import chromium from '@sparticuz/chromium'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

/** Yerel geliştirme için Chrome/Chromium yolu (macOS / Linux). Production'da @sparticuz/chromium kullanılır. */
function getLocalChromePath(): string | undefined {
  if (process.platform === 'darwin') {
    const paths = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      join(process.env.HOME || '', 'Applications', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
    ]
    for (const p of paths) {
      if (p && existsSync(p)) return p
    }
  }
  if (process.platform === 'linux') {
    const paths = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
    for (const p of paths) {
      if (p && existsSync(p)) return p
    }
  }
  return undefined
}

// Türkçe karakterleri HTML entity'lere çevir
function encodeHTMLEntities(text: string): string {
  const entityMap: Record<string, string> = {
    'Ç': '&#199;', 'ç': '&#231;',
    'Ğ': '&#286;', 'ğ': '&#287;',
    'İ': '&#304;', 'ı': '&#305;',
    'Ö': '&#214;', 'ö': '&#246;',
    'Ş': '&#350;', 'ş': '&#351;',
    'Ü': '&#220;', 'ü': '&#252;',
    'â': '&#226;', 'Â': '&#194;',
    'î': '&#238;', 'Î': '&#206;',
    'û': '&#251;', 'Û': '&#219;'
  }

  return text.replace(/[ÇçĞğİıÖöŞşÜüâÂîÎûÛ]/g, (char) => entityMap[char] || char)
}

// HTML escape fonksiyonu (XSS koruması)
export function escapeHTML(text: string | null | undefined): string {
  if (!text) return ''
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

let schoolLogoDataUriCache: string | null = null

export function getSchoolLogoDataUri(): string | null {
  if (schoolLogoDataUriCache !== null) return schoolLogoDataUriCache
  try {
    const logoPath = join(process.cwd(), 'public', 'logo.png')
    if (!existsSync(logoPath)) {
      schoolLogoDataUriCache = ''
      return null
    }
    const b64 = readFileSync(logoPath).toString('base64')
    schoolLogoDataUriCache = `data:image/png;base64,${b64}`
    return schoolLogoDataUriCache
  } catch {
    schoolLogoDataUriCache = ''
    return null
  }
}

function injectGlobalPdfLogo(html: string): string {
  const logoUri = getSchoolLogoDataUri()
  if (!logoUri) return html

  const logoOverlay = `
<style id="global-pdf-logo-style">
.global-pdf-logo {
  position: fixed;
  top: 14px;
  right: 18px;
  width: 84px;
  max-height: 84px;
  object-fit: contain;
  z-index: 9999;
  pointer-events: none;
  opacity: 0.95;
}
</style>
<img class="global-pdf-logo" src="${logoUri}" alt="Levent Okulları logo" />
`

  // Şablonda body varsa logoyu global overlay olarak body başlangıcına ekle.
  const bodyOpenRegex = /<body[^>]*>/i
  if (bodyOpenRegex.test(html)) {
    return html.replace(bodyOpenRegex, (m) => `${m}\n${logoOverlay}`)
  }
  return `${logoOverlay}\n${html}`
}

function normalizeTemplateLogoSources(html: string): string {
  const logoUri = getSchoolLogoDataUri()
  if (!logoUri) return html
  return html
    .replace(/src="\/logo\.png"/g, `src="${logoUri}"`)
    .replace(/src='\/logo\.png'/g, `src='${logoUri}'`)
    // SVG <image href="/logo.png"> (sertifika mührü)
    .replace(/href="\/logo\.png"/g, `href="${logoUri}"`)
}

export type PdfOptions = {
  format?: string
  landscape?: boolean
  margin?: Record<string, string>
  /**
   * Müfredat PDF gibi şablonlarda sağ üstte her sayfaya basılan global overlay logoyu
   * kapatmak için kullanılır.
   */
  disableGlobalLogo?: boolean
  /** Her sayfanın üstüne/altına basılan HTML (Puppeteer şablonu); verilirse kenar boşluğu yer bırakmalıdır */
  headerTemplate?: string
  footerTemplate?: string
  printBackground?: boolean
}

export async function generatePDF(html: string, options?: PdfOptions) {
  const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1'
  let browser: Awaited<ReturnType<typeof puppeteer.launch>>

  if (isProduction) {
    // Reduces memory on Vercel; required for stable @sparticuz/chromium runs
    chromium.setGraphicsMode = false
    browser = await puppeteer.launch({
      args: [...chromium.args, '--disable-dev-shm-usage', '--disable-gpu'],
      executablePath: await chromium.executablePath(),
      headless: true,
    })
  } else {
    const localChrome = getLocalChromePath()
    if (localChrome) {
      browser = await puppeteer.launch({
        executablePath: localChrome,
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      })
    } else {
      try {
        browser = await puppeteer.launch({
          args: chromium.args,
          executablePath: await chromium.executablePath(),
          headless: true,
        })
      } catch {
        throw new Error(
          'PDF oluşturmak için yerelde Google Chrome yüklü olmalı (Applications içinde). Vercel’de otomatik çalışır.'
        )
      }
    }
  }

  const page = await browser.newPage()

  const normalizedLogoHtml = normalizeTemplateLogoSources(html)
  const htmlWithLogo = options?.disableGlobalLogo ? normalizedLogoHtml : injectGlobalPdfLogo(normalizedLogoHtml)
  const encodedHTML = encodeHTMLEntities(htmlWithLogo)
  // networkidle0 often times out on Vercel (Google Fonts @import keeps connections open)
  await page.setContent(encodedHTML, { waitUntil: 'load', timeout: 45_000 })

  const pdf = await page.pdf({
    format: (options?.format || 'A4') as 'A4',
    landscape: options?.landscape ?? false,
    printBackground: options?.printBackground ?? false,
    ...(options?.headerTemplate || options?.footerTemplate
      ? {
          displayHeaderFooter: true,
          headerTemplate: encodeHTMLEntities(options.headerTemplate ?? '<span></span>'),
          footerTemplate: encodeHTMLEntities(options.footerTemplate ?? '<span></span>'),
        }
      : {}),
    margin: options?.margin || {
      top: '10mm',
      right: '15mm',
      bottom: '10mm',
      left: '15mm',
    },
  })

  await browser.close()
  return pdf
}

export function generateCertificateHTML(data: {
  logoBase64: string
  /** Üst satır: LEVENT COLLEGE IB PROGRAMME */
  programmeLine?: string
  /** Belge başlığı (örn. CERTIFICATE OF LANGUAGE EDUCATION) */
  certificateTitle: string
  /** Sırayla gösterilecek alanlar: etiket + değer */
  fields: Array<{ label: string; value: string }>
  /** Puan/seviye paragrafı (varsa) */
  outcomeParagraph?: string
  /** Dil: 'en' | 'tr' – ek açıklama metni için */
  language?: 'tr' | 'en'
}): string {
  const {
    logoBase64,
    programmeLine = 'LEVENT COLLEGE IB PROGRAMME',
    certificateTitle,
    fields,
    outcomeParagraph,
    language = 'en',
  } = data

  const defaultFooter = language === 'en'
    ? 'Throughout the training process, the participant demonstrated consistent effort, progress, and engagement in all language skills. The evidence of their performance and assessment results is provided in the attached file.'
    : 'Eğitim sürecinde katılımcı tüm dil becerilerinde tutarlı çaba, ilerleme ve katılım gösterdi. Performans ve değerlendirme sonuçlarının kanıtı ekli dosyada sunulmaktadır.'

  const fieldRows = fields.map(
    (f) => `
    <div style="margin-bottom: 10px;">
      <span style="font-weight: 600; font-size: 11px;">${escapeHTML(f.label)}</span>
      <span style="margin-left: 4px; border-bottom: 1px solid #333; padding: 0 6px; font-size: 11px;">${escapeHTML(f.value || '')}</span>
    </div>`
  ).join('')

  return `
  <div style="page-break-after: always;">
    <div style="
      background: linear-gradient(180deg, #1e3a5f 0%, #152a45 100%);
      padding: 24px;
      margin: -20px -15px 0 -15px;
      min-height: 100%;
      box-sizing: border-box;
    ">
      <div style="
        background: #fff;
        border: 4px solid #b71c1c;
        outline: 2px solid #d4af37;
        outline-offset: 2px;
        border-radius: 8px;
        padding: 28px 32px;
        max-width: 100%;
        box-sizing: border-box;
      ">
        <div style="text-align: center; margin-bottom: 16px;">
          <img src="data:image/png;base64,${logoBase64}" alt="Logo" style="max-height: 72px; width: auto;" />
        </div>
        <div style="text-align: center; margin-bottom: 8px;">
          <div style="font-size: 14px; font-weight: bold; color: #1a1a1a; letter-spacing: 0.5px;">${escapeHTML(programmeLine)}</div>
          <div style="font-size: 15px; font-weight: bold; text-transform: uppercase; color: #1a1a1a; margin-top: 4px;">${escapeHTML(certificateTitle)}</div>
        </div>
        <div style="margin-top: 20px; font-size: 11px; color: #333;">
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px 24px;">
            ${fieldRows}
          </div>
          ${outcomeParagraph ? `
          <div style="margin-top: 18px; padding: 12px 0; line-height: 1.6; font-size: 11px;">
            ${escapeHTML(outcomeParagraph)}
          </div>
          <div style="margin-top: 10px; font-size: 10px; color: #555;">
            ${defaultFooter}
          </div>
          ` : ''}
        </div>
      </div>
    </div>
  </div>
  `
}

/** Müfredat sayfası HTML (logo, program bilgisi tablosu, aylık haftalık tablolar – ekran görüntüsü şablonu) */
export function generateMufredatPageHTML(data: {
  logoBase64: string
  /** İlk sayfada logo göster; diğer sayfalarda kapat. */
  showLogo?: boolean
  programTitle: string
  programmeName?: string
  instructorName?: string
  programmeDurationWeeks?: string
  participantName?: string
  participantTrId?: string
  months: Array<{
    label: string
    rows: Array<{
      week: string
      subject: string
      objective: string
      practice: string
      achievements: string
    }>
  }>
}): string {
  const {
    logoBase64,
    showLogo = true,
    programTitle,
    programmeName = "LEVENT COLLEGE IB",
    instructorName = "",
    programmeDurationWeeks = "40 weeks",
    participantName = "",
    participantTrId = "",
    months,
  } = data

  const monthTables = months
    .map(
      (m) => `
    <tr>
      <td colspan="5" style="padding: 10px; background-color: #e8e8e8; font-weight: bold; text-align: center; border: 1px solid #000;">
        ${escapeHTML(m.label)}
      </td>
    </tr>
    <tr>
      <th style="border: 1px solid #000; padding: 8px; text-align: center;">Week</th>
      <th style="border: 1px solid #000; padding: 8px; text-align: center;">Subject</th>
      <th style="border: 1px solid #000; padding: 8px; text-align: center;">Objective</th>
      <th style="border: 1px solid #000; padding: 8px; text-align: center;">Practice / Assignment</th>
      <th style="border: 1px solid #000; padding: 8px; text-align: center;">Achievements</th>
    </tr>
    ${m.rows
      .map(
        (r) => `
    <tr>
      <td style="border: 1px solid #000; padding: 6px; vertical-align: top;">${escapeHTML(r.week)}</td>
      <td style="border: 1px solid #000; padding: 6px; vertical-align: top;">${escapeHTML(r.subject)}</td>
      <td style="border: 1px solid #000; padding: 6px; vertical-align: top;">${escapeHTML(r.objective)}</td>
      <td style="border: 1px solid #000; padding: 6px; vertical-align: top;">${escapeHTML(r.practice)}</td>
      <td style="border: 1px solid #000; padding: 6px; vertical-align: top;">${escapeHTML(r.achievements)}</td>
    </tr>`
      )
      .join("")}`
    )
    .join("")

  return `
  <div style="page-break-after: always;">
    ${
      showLogo
        ? `<div style="text-align: center; margin-bottom: 16px;">
      <img src="data:image/png;base64,${logoBase64}" alt="Logo" style="max-height: 80px; width: auto;" />
    </div>`
        : ""
    }
    <h1 style="text-align: center; font-size: 16px; font-weight: bold; text-transform: uppercase; margin-bottom: 16px;">
      ${escapeHTML(programTitle)}
    </h1>
    <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 20px;">
      <tr>
        <td style="border: 1px solid #000; padding: 8px; width: 22%; font-weight: bold;">Participant Name &amp; Surname</td>
        <td style="border: 1px solid #000; padding: 8px; width: 28%;">${escapeHTML(participantName)}</td>
        <td style="border: 1px solid #000; padding: 8px; width: 22%; font-weight: bold;">Instructor Name</td>
        <td style="border: 1px solid #000; padding: 8px; width: 28%;">${escapeHTML(instructorName)}</td>
      </tr>
      <tr>
        <td style="border: 1px solid #000; padding: 8px; font-weight: bold;">Participant TR ID No</td>
        <td style="border: 1px solid #000; padding: 8px;">${escapeHTML(participantTrId)}</td>
        <td style="border: 1px solid #000; padding: 8px; font-weight: bold;">Programme Name</td>
        <td style="border: 1px solid #000; padding: 8px;">${escapeHTML(programmeName)}</td>
      </tr>
      <tr>
        <td style="border: 1px solid #000; padding: 8px; font-weight: bold;">Programme Duration (week)</td>
        <td style="border: 1px solid #000; padding: 8px;">${escapeHTML(programmeDurationWeeks)}</td>
        <td style="border: 1px solid #000; padding: 8px;" colspan="2"></td>
      </tr>
    </table>
    <table style="width: 100%; border-collapse: collapse; font-size: 10px;">
      ${monthTables}
    </table>
  </div>
  `
}

// IB Activity Report HTML Generator (Türkçe/İngilizce)
export function generateIBActivityReportHTML(data: {
  student: {
    firstName: string
    lastName: string
    grade: string
    /** Yoksa raporda "Belirtilmemiş" yazılır */
    birthDate: string | null
  }
  activities: Array<{
    type: string
    title: string
    description: string | null
    activityDate: string
    location: string | null
    organizer: string | null
    /** Sayı → dakika; metin → olduğu gibi (örn. "2 gün 4 saat") */
    duration: number | string | null
    participants: number | null
    outcome: string | null
    evidence: string
    notes: string | null
    verifiedAt: string | null
  }>
  language: 'tr' | 'en'
  /** Müfredat sayfası HTML (varsa faaliyet raporundan önce eklenir) */
  mufredatHtml?: string
}) {
  const { student, activities, language, mufredatHtml } = data
  const isEnglish = language === 'en'

  const translations = {
    tr: {
      title: 'IB PROGRAM ÖĞRENCİ FAALİYET RAPORU',
      studentInfo: 'ÖĞRENCİ BİLGİLERİ',
      studentName: 'Ad Soyad',
      grade: 'Sınıf',
      birthDate: 'Doğum Tarihi',
      activities: 'FAALİYETLER',
      activityType: 'Tip',
      date: 'Tarih',
      location: 'Konum',
      organizer: 'Organizatör',
      duration: 'Süre',
      participants: 'Katılımcı Sayısı',
      description: 'Açıklama',
      outcome: 'Sonuç/Kazanım',
      evidence: 'Kanıt',
      verifiedAt: 'Doğrulanma Tarihi',
      totalActivities: 'Toplam Faaliyet Sayısı',
      reportDate: 'Rapor Tarihi',
      minutes: 'dakika',
      verified: 'Doğrulanmış',
      notes: 'Notlar',
    },
    en: {
      title: 'IB PROGRAM STUDENT ACTIVITY REPORT',
      studentInfo: 'STUDENT INFORMATION',
      studentName: 'Full Name',
      grade: 'Grade',
      birthDate: 'Date of Birth',
      activities: 'ACTIVITIES',
      activityType: 'Type',
      date: 'Date',
      location: 'Location',
      organizer: 'Organizer',
      duration: 'Duration',
      participants: 'Number of Participants',
      description: 'Description',
      outcome: 'Outcome/Achievement',
      evidence: 'Evidence',
      verifiedAt: 'Verification Date',
      totalActivities: 'Total Number of Activities',
      reportDate: 'Report Date',
      minutes: 'minutes',
      verified: 'Verified',
      notes: 'Notes',
    }
  }

  const t = translations[language]

  const activityTypeLabels: Record<string, { tr: string; en: string }> = {
    ETKINLIK: { tr: 'Etkinlik', en: 'Event' },
    GEZI: { tr: 'Gezi', en: 'Trip' },
    PROJE: { tr: 'Proje', en: 'Project' },
    SINAV: { tr: 'Sınav', en: 'Exam' },
    YARISMA: { tr: 'Yarışma', en: 'Competition' },
    SEMINER: { tr: 'Seminer', en: 'Seminar' },
    WORKSHOP: { tr: 'Workshop', en: 'Workshop' },
    SPORT: { tr: 'Spor', en: 'Sport' },
    SANAT: { tr: 'Sanat', en: 'Art' },
    SOSYAL: { tr: 'Sosyal Sorumluluk', en: 'Social Responsibility' },
    DIL: { tr: 'Dil Faaliyeti', en: 'Language Activity' },
    BILIM: { tr: 'Bilim', en: 'Science' },
    DEGER: { tr: 'Değerler Eğitimi', en: 'Values Education' },
    DIGER: { tr: 'Diğer', en: 'Other' },
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    if (isEnglish) {
      return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    }
    return date.toLocaleDateString('tr-TR', { year: 'numeric', month: 'long', day: 'numeric' })
  }

  const activityRows = activities.map((activity, index) => {
    const typeLabel = activityTypeLabels[activity.type]?.[language] || activity.type
    const notSpecified = language === 'en' ? 'Not specified' : 'Belirtilmemiş'

    // Text content for first page
    const textContent = `
      <div style="page-break-after: always;">
        <div style="margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 15px;">
            <div>
              <h3 style="margin: 0; font-size: 16px; font-weight: bold; color: #1a1a1a;">${index + 1}. ${escapeHTML(activity.title)}</h3>
              <span style="display: inline-block; margin-top: 5px; padding: 4px 10px; background-color: #e3f2fd; color: #1976d2; border-radius: 3px; font-size: 11px; font-weight: 600;">${escapeHTML(typeLabel)}</span>
            </div>
            <span style="font-size: 12px; color: #666; font-weight: 600;">${formatDate(activity.activityDate)}</span>
          </div>
          
          <table style="width: 100%; margin-top: 10px; font-size: 11px; border-collapse: collapse;">
            <tr>
              <td style="width: 30%; padding: 8px 0; color: #666; font-weight: 600; vertical-align: top;">${t.location}:</td>
              <td style="padding: 8px 0; color: #333; vertical-align: top;">${activity.location && activity.location.trim() !== '' ? escapeHTML(activity.location) : `<span style="color: #999; font-style: italic;">${notSpecified}</span>`}</td>
            </tr>
            <tr>
              <td style="width: 30%; padding: 8px 0; color: #666; font-weight: 600; vertical-align: top;">${t.organizer}:</td>
              <td style="padding: 8px 0; color: #333; vertical-align: top;">${activity.organizer && activity.organizer.trim() !== '' ? escapeHTML(activity.organizer) : `<span style="color: #999; font-style: italic;">${notSpecified}</span>`}</td>
            </tr>
            <tr>
              <td style="width: 30%; padding: 8px 0; color: #666; font-weight: 600; vertical-align: top;">${t.duration}:</td>
              <td style="padding: 8px 0; color: #333; vertical-align: top;">${typeof activity.duration === 'string' && activity.duration.trim() !== '' ? escapeHTML(activity.duration) : typeof activity.duration === 'number' ? `${activity.duration} ${t.minutes}` : `<span style="color: #999; font-style: italic;">${notSpecified}</span>`}</td>
            </tr>
            <tr>
              <td style="width: 30%; padding: 8px 0; color: #666; font-weight: 600; vertical-align: top;">${t.participants}:</td>
              <td style="padding: 8px 0; color: #333; vertical-align: top;">${activity.participants !== null && activity.participants !== undefined ? activity.participants : `<span style="color: #999; font-style: italic;">${notSpecified}</span>`}</td>
            </tr>
          </table>
          
          <div style="margin-top: 15px; padding: 10px; background-color: #f5f5f5; border-radius: 3px; border-left: 3px solid #1976d2;">
            <div style="font-size: 11px; color: #666; font-weight: 600; margin-bottom: 8px;">${t.description}:</div>
            <div style="font-size: 11px; color: #333; line-height: 1.6; white-space: pre-wrap;">${activity.description && activity.description.trim() !== '' ? escapeHTML(activity.description) : `<span style="color: #999; font-style: italic;">${notSpecified}</span>`}</div>
          </div>
          
          <div style="margin-top: 10px; padding: 10px; background-color: #e8f5e9; border-radius: 3px; border-left: 3px solid #4caf50;">
            <div style="font-size: 11px; color: #666; font-weight: 600; margin-bottom: 8px;">${t.outcome}:</div>
            <div style="font-size: 11px; color: #333; line-height: 1.6; white-space: pre-wrap;">${activity.outcome && activity.outcome.trim() !== '' ? escapeHTML(activity.outcome) : `<span style="color: #999; font-style: italic;">${notSpecified}</span>`}</div>
          </div>
          
          <div style="margin-top: 10px; padding: 10px; background-color: #fff3cd; border-radius: 3px; border-left: 3px solid #ffc107;">
            <div style="font-size: 11px; color: #666; font-weight: 600; margin-bottom: 8px;">${t.notes}:</div>
            <div style="font-size: 11px; color: #333; line-height: 1.6; white-space: pre-wrap;">${activity.notes && activity.notes.trim() !== '' ? escapeHTML(activity.notes) : `<span style="color: #999; font-style: italic;">${notSpecified}</span>`}</div>
          </div>
          
          ${activity.verifiedAt ? `
          <div style="margin-top: 10px; padding: 8px; background-color: #e8f5e9; border-radius: 3px;">
            <div style="font-size: 11px; color: #2e7d32; font-weight: 600;">
              <span>${t.verified}:</span> ${formatDate(activity.verifiedAt)}
            </div>
          </div>
          ` : ''}
        </div>
      </div>
    `

    // Evidence content for second page
    const evidenceContent = `
      <div style="page-break-before: always;">
        <div style="margin-bottom: 20px;">
          <h3 style="margin: 0 0 15px 0; font-size: 16px; font-weight: bold; color: #1a1a1a;">${index + 1}. ${escapeHTML(activity.title)} - ${t.evidence}</h3>
          <div style="padding: 15px; background-color: #fff; border: 1px solid #e0e0e0; border-radius: 3px;">
            <div style="font-size: 11px; color: #666; font-weight: 600; margin-bottom: 10px;">${t.evidence}:</div>
            ${activity.evidence && activity.evidence.trim() !== '' ? (() => {
        const evidenceUrl = activity.evidence.trim()
        const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp']
        const isImage = imageExtensions.some(ext => evidenceUrl.toLowerCase().includes(ext))

        if (isImage) {
          return `<div style="margin-top: 10px; text-align: center;">
                  <img src="${escapeHTML(evidenceUrl)}" alt="Evidence" style="max-width: 100%; max-height: 600px; border: 1px solid #e0e0e0; border-radius: 4px; display: block; margin: 0 auto;" />
                  <a href="${escapeHTML(evidenceUrl)}" target="_blank" style="color: #1976d2; text-decoration: underline; font-size: 10px; display: inline-block; margin-top: 10px; word-break: break-all;">${escapeHTML(evidenceUrl)}</a>
                </div>`
        } else {
          return `<a href="${escapeHTML(evidenceUrl)}" target="_blank" style="color: #1976d2; word-break: break-all; text-decoration: underline; font-size: 11px;">${escapeHTML(evidenceUrl)}</a>`
        }
      })() : `<span style="color: #999; font-style: italic; font-size: 11px;">${notSpecified}</span>`}
          </div>
        </div>
      </div>
    `

    return textContent + evidenceContent
  }).join('')

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        body {
          font-family: 'Arial', 'Helvetica', sans-serif;
          font-size: 12px;
          line-height: 1.6;
          color: #333;
          padding: 20px;
        }
        .header {
          text-align: center;
          margin-bottom: 30px;
          padding-bottom: 20px;
          border-bottom: 3px solid #1976d2;
        }
        .header h1 {
          font-size: 20px;
          font-weight: bold;
          color: #1976d2;
          margin-bottom: 10px;
        }
        .student-info {
          margin-bottom: 25px;
          padding: 15px;
          background-color: #f5f5f5;
          border-radius: 5px;
        }
        .student-info h2 {
          font-size: 14px;
          font-weight: bold;
          margin-bottom: 10px;
          color: #1a1a1a;
        }
        .info-row {
          display: flex;
          margin-bottom: 8px;
          font-size: 11px;
        }
        .info-label {
          width: 150px;
          font-weight: 600;
          color: #666;
        }
        .info-value {
          flex: 1;
          color: #333;
        }
        .summary {
          margin-bottom: 25px;
          padding: 12px;
          background-color: #e3f2fd;
          border-radius: 5px;
          font-size: 11px;
        }
        .footer {
          margin-top: 30px;
          padding-top: 15px;
          border-top: 1px solid #e0e0e0;
          text-align: right;
          font-size: 14px;
          font-weight: 600;
          color: #333;
        }
      </style>
    </head>
    <body>
      ${mufredatHtml ?? ""}
      <div class="header">
        <h1>${t.title}</h1>
      </div>
      
      <div class="student-info">
        <h2>${t.studentInfo}</h2>
        <div class="info-row">
          <div class="info-label">${t.studentName}:</div>
          <div class="info-value">${escapeHTML(student.firstName)} ${escapeHTML(student.lastName)}</div>
        </div>
        <div class="info-row">
          <div class="info-label">${t.grade}:</div>
          <div class="info-value">${escapeHTML(student.grade)}</div>
        </div>
        <div class="info-row">
          <div class="info-label">${t.birthDate}:</div>
          <div class="info-value">${student.birthDate ? formatDate(student.birthDate) : (isEnglish ? 'Not specified' : 'Belirtilmemiş')}</div>
        </div>
      </div>
      
      <div class="summary">
        <strong>${t.totalActivities}:</strong> ${activities.length}
      </div>
      
      <div style="margin-top: 20px;">
        <h2 style="font-size: 14px; font-weight: bold; margin-bottom: 15px; color: #1a1a1a;">${t.activities}</h2>
        ${activityRows}
      </div>
      
      <div class="footer">
        ${t.reportDate}: ${formatDate(new Date().toISOString())}
      </div>
    </body>
    </html>
  `
}