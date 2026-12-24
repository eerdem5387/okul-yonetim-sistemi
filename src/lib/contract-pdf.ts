/**
 * Kayıt sözleşmesi PDF'i (Yeni Kayıt ve Kayıt Yenileme).
 *
 * Sayfa düzeni kuralları:
 * - Her belge/bölüm `.block` içindedir ve ikiye bölünmez; sığmıyorsa bütünüyle sonraki sayfaya geçer.
 * - Zorunlu sayfa sonu yoktur: sayfada yer varsa sıradaki bölüm aynı sayfaya basılır.
 * - İmza alanı ait olduğu metnin bloğundadır, tek başına başka sayfaya düşmez.
 * Canlı sunucuda tek yazı tipi Open Sans'tır (Arial'dan geniştir); düzen değişikliği onunla denenmelidir.
 */
import { escapeHTML, getSchoolLogoDataUri, type PdfOptions } from '@/lib/pdf-generator'

type Data = Record<string, unknown>

type ContractStudent = {
  firstName: string; lastName: string; tcNumber: string; grade: string; address: string; birthDate: string
  motherName: string; motherTc: string; motherPhone: string; motherAddress: string; motherOccupation: string
  fatherName: string; fatherTc: string; fatherPhone: string; fatherAddress: string; fatherOccupation: string
}

/** Sözleşme PDF'lerinde öğrenci adresi — contractData veya öğrenci kaydından */
export function resolveStudentAddress(
  contractData: Record<string, unknown>,
  student?: { address?: string | null }
): string {
  const fromContract = contractData.address ?? contractData.studentAddress
  if (fromContract != null && String(fromContract).trim() !== "") {
    return String(fromContract).trim()
  }
  if (student?.address?.trim()) return student.address.trim()
  return ""
}

/** Sözleşme PDF'lerinde sabit varsayılan yıl yerine kayıtlı etiket; yoksa anlaşılır yer tutucu. */
export function pdfAcademicYearLabel(contractData: Record<string, unknown>): string {
  const y = contractData.academicYear
  if (y != null && String(y).trim() !== '') return String(y).trim()
  const name = contractData.academicYearName
  if (name != null && String(name).trim() !== '') return String(name).trim()
  return '—'
}

/** Nesne/dizi içindeki tüm metin değerlerini HTML'e güvenli hale getirir (sayı, boolean vb. olduğu gibi kalır). */
function escapeDeep<T>(value: T): T {
  if (typeof value === 'string') return escapeHTML(value) as unknown as T
  if (Array.isArray(value)) return value.map((v) => escapeDeep(v)) as unknown as T
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = escapeDeep(v)
    return out as T
  }
  return value
}

/** "2026-12-24" ya da tarih → "24.12.2026"; okunamayan metin olduğu gibi kalır */
function formatDateTR(value: unknown): string {
  if (!value) return ''
  if (value instanceof Date) return value.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' })
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value))
  return iso ? `${iso[3]}.${iso[2]}.${iso[1]}` : String(value)
}

// TL format helper (binlik ayraçlı)
function formatTL(value: unknown): string {
  const num = typeof value === 'string' ? Number(value) : (typeof value === 'number' ? value : NaN)
  if (!isFinite(num)) return ''
  return new Intl.NumberFormat('tr-TR').format(num)
}

function parseFeeAmount(value: unknown): number | null {
  const s = String(value ?? '').trim().replace(',', '.')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Ödeme tablosunda 0 veya boş satırları göstermez; geçmiş sözleşmelerde kayıtlı değerler korunur. */
function renderMainContractPaymentRows(contractData: Record<string, unknown>): string {
  const rows: Array<{ label: string; announced: unknown; student: unknown; indent?: boolean }> = [
    { label: 'Öğrenim Ücreti', announced: contractData.announcedTuitionFee, student: contractData.studentTuitionFee },
    { label: 'Kıyafet Ücreti', announced: contractData.announcedClothingFee, student: contractData.studentClothingFee },
    { label: 'Takviye Kursu', announced: contractData.announcedCourseFee, student: contractData.studentCourseFee, indent: true },
    { label: 'Kırtasiye', announced: contractData.announcedStationeryFee, student: contractData.studentStationeryFee, indent: true },
    { label: 'Etüt', announced: contractData.announcedStudyHallFee, student: contractData.studentStudyHallFee, indent: true },
  ]

  return rows
    .filter((row) => {
      const announced = parseFeeAmount(row.announced)
      const student = parseFeeAmount(row.student)
      return (announced !== null && announced !== 0) || (student !== null && student !== 0)
    })
    .map((row) => {
      const announced = parseFeeAmount(row.announced)
      const student = parseFeeAmount(row.student)
      return `
          <tr>
            <td class="name${row.indent ? ' indent' : ''}">${row.label}</td>
            <td>${announced !== null && announced !== 0 ? formatTL(announced) : ''}</td>
            <td>${student !== null && student !== 0 ? formatTL(student) : ''}</td>
          </tr>`
    })
    .join('')
}

function studentContractFeeLabel(contractData: Record<string, unknown>): string {
  const total = parseFeeAmount(contractData.studentTotal)
  if (total !== null && total !== 0) return formatTL(total)
  const tuition = parseFeeAmount(contractData.studentTuitionFee)
  if (tuition !== null && tuition !== 0) return formatTL(tuition)
  return ''
}

// YYYY-MM → Türkçe "Ay YYYY"
function monthLabelTR(yyyyMm: string): string {
  if (!/^\d{4}-\d{2}$/.test(yyyyMm)) return yyyyMm || ''
  const [y, m] = yyyyMm.split('-').map(Number)
  const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
  const idx = Math.max(1, Math.min(12, m)) - 1
  return `${months[idx]} ${y}`
}

// Installments table renderer
function renderInstallmentsTable(installments: unknown): string {
  if (!Array.isArray(installments) || installments.length === 0) return ''
  type Item = { month?: string; label?: string; amount?: unknown }
  const items: Item[] = installments as Item[]
  const rows = items.map((it) => {
    const label = it.label || (it.month ? monthLabelTR(it.month) : '')
    return `
      <tr>
        <td>${label || '—'}</td>
        <td>${formatTL(it.amount)} TL</td>
      </tr>
    `
  }).join('')
  const total = items.reduce((acc, it) => {
    const n = typeof it.amount === 'string' ? Number(it.amount) : (typeof it.amount === 'number' ? it.amount : 0)
    return acc + (isFinite(n) ? n : 0)
  }, 0)
  return `
    <table class="months" style="margin-top: 2mm;">
      <thead>
        <tr>
          <th>Ay</th>
          <th>Tutar (TL)</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
        <tr style="font-weight:bold;">
          <td>Toplam Taksit Tutarı</td>
          <td>${formatTL(total)} TL</td>
        </tr>
      </tbody>
    </table>
  `
}

const STYLES = `
  * { box-sizing: border-box; }
  body { font-family: 'Open Sans', Arial, sans-serif; font-size: 9pt; line-height: 1.35; margin: 0; color: #111; }
  .block { break-inside: avoid; margin-bottom: 5mm; }
  .doc-title { font-size: 12pt; font-weight: bold; text-align: center; background: #eef2f7; border-top: 1.5pt solid #1e3a5f; border-bottom: 0.5pt solid #1e3a5f; padding: 1.3mm 3mm; margin-bottom: 2.5mm; }
  .doc-title small { display: block; font-size: 9.5pt; font-weight: bold; }
  .part { margin-bottom: 2.5mm; }
  .part-title { font-size: 9pt; font-weight: bold; color: #1e3a5f; border-bottom: 0.5pt solid #1e3a5f; padding-bottom: 0.6mm; margin-bottom: 1.4mm; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 7mm; row-gap: 1.2mm; }
  .grid.four { grid-template-columns: repeat(4, auto); justify-content: space-between; column-gap: 4mm; }
  .field { display: flex; align-items: baseline; gap: 2mm; min-width: 0; }
  .field.wide { grid-column: 1 / -1; }
  .field b { flex: none; font-size: 8.5pt; }
  .field span { flex: 1; min-width: 0; min-height: 4.6mm; border-bottom: 0.4pt solid #777; padding: 0 1mm 0.3mm; overflow-wrap: anywhere; }
  .four .field span { flex: none; border: 0; min-width: 14mm; min-height: 0; }
  .field span:empty::before { content: '\\00a0'; }
  .field .gap { display: inline-block; width: 24mm; border: 0; }
  .field.plain span { border: 0; }
  .single { display: grid; row-gap: 1.2mm; }
  .four .field span:empty { border-bottom: 0.4pt solid #777; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 0.5pt solid #666; padding: 0.8mm 2mm; text-align: center; font-size: 8.5pt; overflow-wrap: anywhere; }
  th { background: #eef2f7; font-weight: bold; }
  td.name { text-align: left; }
  td.indent { padding-left: 6mm; }
  .parents { table-layout: fixed; }
  .parents td:first-child, .parents th:first-child { width: 24%; text-align: left; font-weight: bold; }
  .months { table-layout: fixed; }
  .notice { border: 1pt solid #111; background: #fff9e6; padding: 3mm; }
  .notice .warn { margin-top: 2mm; font-weight: bold; }
  ol { margin: 0; padding-left: 6mm; font-size: 8.5pt; }
  li { margin-bottom: 0.5mm; }
  p { margin: 0 0 1.2mm; text-align: justify; }
  .right { text-align: right; font-weight: bold; line-height: 1.35; }
  .handwriting { display: flex; align-items: flex-end; gap: 2mm; }
  .handwriting i { flex: 1; border-bottom: 0.8pt dotted #111; height: 6mm; }
  .signs { display: flex; justify-content: space-between; margin-top: 1mm; }
  .sign { width: 58mm; text-align: center; font-size: 8.5pt; font-weight: bold; }
  .sign::before { content: ''; display: block; height: 12mm; border-bottom: 0.6pt solid #111; margin-bottom: 1mm; }
  .date-sign { display: flex; justify-content: space-between; align-items: flex-end; }
  .date-sign .field { width: 75mm; margin-bottom: 5mm; }
  .check { display: inline-block; width: 3.6mm; height: 3.6mm; border: 0.7pt solid #111; vertical-align: -0.5mm; }
  .check svg { display: block; width: 100%; height: 100%; }
  .footnote { text-align: center; font-size: 8pt; color: #555; }
`

const val = (v: unknown) => (v === undefined || v === null || v === '' ? '' : String(v))

/** Etiket + altı çizgili değer; değer yoksa elle doldurulabilmesi için boş çizgi kalır */
const field = (label: string, value: unknown, wide = false) =>
  `<div class="field${wide ? ' wide' : ''}"><b>${label}:</b><span>${val(value)}</span></div>`

/** Tutar; yoksa elle yazılacak boşluk ve TL */
const amount = (text: string) => (text ? `${text} TL` : '<span class="gap"></span> TL')

const part = (title: string, content: string) =>
  `<div class="part"><div class="part-title">${title}</div>${content}</div>`

const title = (text: string, sub = '') => `<div class="doc-title">${text}${sub ? `<small>${sub}</small>` : ''}</div>`

const signs = (...labels: string[]) => `<div class="signs">${labels.map((l) => `<div class="sign">${l}</div>`).join('')}</div>`

const block = (...content: string[]) => `<section class="block">${content.join('')}</section>`

/** Canlı sunucunun yazı tipinde ✓ ve ☐ yoktur; kutu çizilerek basılır */
const check = (on: boolean) =>
  `<i class="check">${on ? '<svg viewBox="0 0 10 10"><path d="M2 5.2 4.2 7.6 8.2 2.4" fill="none" stroke="#111" stroke-width="1.5"/></svg>' : ''}</i>`

/**
 * Anne ve baba bilgileri. Velinin imzaladığı her belgede velilerin TC Kimlik No'su bulunmalıdır;
 * kayıtta yoksa hücre elle doldurulabilmesi için boş kalır.
 */
function parentsTable(s: ContractStudent, options: { contact?: boolean; heads?: [string, string]; tc?: string } = {}): string {
  const { contact = false, heads = ['ANNE', 'BABA'], tc = 'TC Kimlik No' } = options
  const rows: Array<[string, string, string]> = [
    ['Ad Soyad', s.motherName, s.fatherName],
    [tc, s.motherTc, s.fatherTc],
    ['Telefon', s.motherPhone, s.fatherPhone],
    ...(contact
      ? ([
          ['Adres', s.motherAddress, s.fatherAddress],
          ['Meslek', s.motherOccupation, s.fatherOccupation],
        ] as Array<[string, string, string]>)
      : []),
  ]
  return `<table class="parents"><thead><tr><th></th><th>${heads[0]}</th><th>${heads[1]}</th></tr></thead><tbody>${rows
    .map(([label, mother, father]) => `<tr><td>${label}</td><td>${val(mother)}</td><td>${val(father)}</td></tr>`)
    .join('')}</tbody></table>`
}

/**
 * Sözleşmenin geçerlilik tarihi: öğretim yılının başladığı yılın 30 Haziran'ı (2027-2028 → 30.06.2027).
 * 2026-2027 ve öncesi sözleşmeler 30.06.2026 ile imzalandı; yeniden indirilince değişmemelidir.
 */
function validUntil(yearLabel: string): string {
  const start = Number(/\d{4}/.exec(yearLabel)?.[0] ?? 0)
  return `30.06.${Math.max(start, 2026)}`
}

function mainContract(s: ContractStudent, c: Data): string {
  const year = pdfAcademicYearLabel(c)
  const fullName = `${s.firstName} ${s.lastName}`
  const plan = c.paymentPlan && c.paymentPlan !== c.paymentMethod ? c.paymentPlan : ''
  return [
    block(
      title('EĞİTİM ÖĞRETİM HİZMET SÖZLEŞMESİ', `${year} ÖĞRETİM YILI`),
      `<div class="part grid four">${field('Okul Ruhsat No', c.schoolLicenseNo)}${field('Sözleşme No', c.contractNo)}${field('Sorumlu', c.registrationResponsible)}${field('Tarih', formatDateTR(c.registrationDate))}</div>`,
      part(
        'ÖĞRENCİ BİLGİLERİ',
        `<div class="grid">${field('Öğrenci Adı', c.studentName || fullName)}${field('Sınıfı', c.studentClass || s.grade)}${field('TC Kimlik No', c.studentTC || s.tcNumber)}${field('Doğum Tarihi', formatDateTR(c.studentBirthDate || s.birthDate))}${field('Adres', resolveStudentAddress(c, s), true)}</div>`
      ),
      part('VELİ BİLGİLERİ', parentsTable(s, { contact: true })),
      part(
        `ÖDEME BİLGİLERİ (${year} Öğretim Yılı İçin)`,
        `<table><thead><tr><th>ÜCRET TÜRÜ</th><th>Meb'in Belirlediği Ücret (KDV Dahil)</th><th>ÖĞRENCİ İÇİN (KDV Dahil)</th></tr></thead><tbody>${renderMainContractPaymentRows(c)}</tbody></table>`
      ),
      c.paymentPlan || c.paymentMethod
        ? part(
            'ÖDEME PLANI',
            `<div class="grid">${c.paymentMethod ? field('Ödeme Şekli', `<strong>${c.paymentMethod}</strong>`, !plan) : ''}${plan ? field('Seçilen Ödeme Planı', `<strong>${plan}</strong>`, true) : ''}</div>`
          )
        : '',
      `<div class="grid">${field('Tarih', formatDateTR(c.contractDate))}${field('Kaydı Yapan', c.registrarName)}</div>`,
      signs('Veli İmzası', 'Okul Müdürü İmzası')
    ),
    c.registrationDate || c.paymentDueDate
      ? block(
          `<div class="notice"><div class="part-title">BORÇ MUACCELİYET TARİHİ</div><div class="single">${field('Kayıt İşleminin Gerçekleştirildiği Tarih', formatDateTR(c.registrationDate))}${field('Ödemenin Yapılması Gereken Son Tarih', formatDateTR(c.paymentDueDate))}</div><div class="warn">MUACCELİYET TARİHİ SONRASI AYLIK GECİKME ZAMMI ORANI % 3,02 OLARAK UYGULANACAKTIR.</div></div>`
        )
      : '',
    block(
      title('ŞARTLAR'),
      `<ol><li>Öğrenci eğitimi, kayıtlı olduğu veya nakil yapıldığı okuldaki tüm sınıfların sonuna kadar devam eder. Sözleşme, imzalandığı öğretim yılının 15 Haziran tarihinde sona erer.</li><li>Öğrenci bir sonraki öğretim yılında okula devam etmek isterse, <strong>Ödeme Bilgileri Bölümünde Öğrenci İçin Belirlenen Öğrenim Ücreti</strong>ne göre artış yapılacaktır.</li><li>Kurum, bir sonraki yılın eğitim ve öğretim ücretleri ile diğer ücretleri (takviye kursları, yemek, servis, kıyafet, kırtasiye, yurt vb.) Ocak ayından Mayıs ayı sonuna kadar duyurur.</li><li>Okulun ara sınıflarının eğitim ücretleri, Milli Eğitim Bakanlığı mevzuatına göre belirlenir.</li><li>Sözleşmesi sona eren velinin fiyatlandırması, yeni kayıt olan öğrenci fiyatı üzerinden yapılır.</li><li>Kurumun eğitim ve öğretim ücretleri, kurum adına açılan ve valiliğe bildirilen banka hesabına yatırılarak tahsil edilir.</li><li>Kurum, iş takviminde belirtilen süre içinde ücretlerini ödemeyen öğrencilerin kayıtlarını yenilememe hakkını saklı tutar.</li><li>Yenileme dönemlerinde kayıtlarını yenilemeyen öğrenciler, e-okul sistemindeki öğrenci ücretleri üzerinden fiyatlandırılır.</li><li>Bu sözleşme ile kaydı garanti edilen öğrencinin daha önce gizlenen okul disiplin cezası olduğu tespit edilirse bu sözleşme geçersiz sayılır.</li><li>Öğrencilerin önceki öğretim dönemlerinde sınıf tekrarı yaptığı veya aşırı devamsızlık yaptığı tespit edilirse, Kurucu kayıt sözleşmesini feshedebilir.</li><li>İlk taksit veya iki taksit üst üste zamanında ödenmezse, Kurucu kayıt taahhüt sözleşmesini feshedebilir.</li><li>Öğrenim ücreti içinde yemek, servis, kaynak ücretleri ve okul forması bulunmamaktadır.</li><li>Öğrenci ücreti içinde yurt içi ve yurt dışı seyahat masrafları bulunmamaktadır.</li><li>Öğrenci kayıt olduktan sonra okul kurallarına uymazsa, okul yönetiminin talebi üzerine kayıt sözleşmesi feshedilebilir.</li><li>Öğrenci velisi, kurumun mal ve demirbaşlarına verilen zararlardan sorumludur.</li><li>Sözleşme imzalayan öğrencinin sözleşme feshi durumunda ödeme şartları: Belirlenen ücretin %10'u ödenir.</li><li>KDV oranlarındaki aşağı yönlü değişiklikler öğrenci sözleşmesine yansıtılmayacaktır.</li><li>Bu sözleşme ${validUntil(year)} tarihine kadar geçerlidir.</li></ol>`,
      signs('Öğrenci Velisi', 'Okul Kurucusu<br>ABDULKADİR ERDEM')
    ),
    block(
      title('ÖDEME TAAHHÜTNAMESİ'),
      `<div class="part grid">${field('Öğrenci Adı', c.contractStudentName || fullName)}${field('Öğrenci için belirlenen ücret', amount(studentContractFeeLabel(c)))}</div>`,
      `<div class="part">${parentsTable(s, { contact: true, heads: ['Öğrenci Anne Bilgileri', 'Öğrenci Baba Bilgileri'], tc: 'TC' })}</div>`,
      part('ŞARTLAR:', `<ol><li>Yukarıda belirtilen ücretlerin tamamını, belirlenen tarihlerde ödemeyi taahhüt ederim.</li><li>Ödeme planına uygun olarak taksitlerimi zamanında ödeyeceğim.</li><li>Geciken ödemeler için belirlenen faiz oranını kabul ediyorum.</li><li>Bu taahhütname, eğitim öğretim hizmet sözleşmesinin ayrılmaz bir parçasıdır.</li></ol>`),
      signs('Veli İmzası', 'Tarih')
    ),
    block(
      title('ÖDEME PLANI TAAHHÜDÜ'),
      `<div class="part grid">${field('Öğrenci Adı', c.contractStudentName || fullName, true)}</div>`,
      `<div class="part">${parentsTable(s, { heads: ['Öğrenci Anne Bilgileri', 'Öğrenci Baba Bilgileri'], tc: 'TC' })}</div>`,
      part(
        'ÖDEME PLANI DETAYLARI:',
        `<div class="grid">${field('Toplam Ücret', amount(studentContractFeeLabel(c)))}${field('Peşinat', amount(formatTL(c.downPayment)))}${field('Taksit Başlangıç', formatDateTR(c.installmentStartDate), true)}</div>${renderInstallmentsTable(c.installments)}`
      ),
      part('ÖDEME KOŞULLARI:', `<ol><li>Peşinat, kayıt sırasında nakit olarak alınacaktır.</li><li>Ödeme planına uyulmaması durumunda sözleşme feshedilebilir.</li></ol>`),
      signs('Veli İmzası', 'Tarih')
    ),
    block(
      title('RİZE LEVENT OKULLARI', 'EĞİTİM ÖĞRETİM ÜCRETLERİ MUTABAKAT BELGESİ'),
      `<p>Aşağıda bilgileri beyan edilen öğrenciye ait ${year} eğitim öğretim dönemine ait ücretler, tabloda belirtilen tarihte muaccel olacaktır. Bu tarihten sonra muaccel borç için Maliye Bakanlığı'nın ilan ettiği aylık gecikme zammı oranı ile güncelleştirilecektir.</p><p>Öğrenci Eğitim Öğretim Ücreti, sözleşme yenileme tarihinde belirlenir. Ücretin sözleşmede belirtilen şekilde Son ödeme tarihine kadar ödenmesi gereklidir.</p><p>Bu tarihten itibaren ödeme, gecikmiş borç hükmüyle, ay olarak gecikme süresi kadar temerrüt faizi eklenecek olup, tahsilatta temerrüde dair, 3095 Sayılı Kanun hükümleri uygulanacaktır.</p>`,
      `<div class="part right">AKEM EĞT ÖĞRT LTD ŞTİ ADINA<br>Şirket Müdürü<br>Emin Usta</div>`,
      `<div class="part grid">${field('Öğrenci Ad Soyad', c.studentName || fullName)}${field('Sınıfı', c.studentClass || s.grade)}${field('Öğrenci TC Kimlik No', c.studentTC || s.tcNumber)}${field('Okul numarası', c.contractNo)}${field('Adresi', resolveStudentAddress(c, s), true)}</div>`,
      part('VELİ BİLGİLERİ', parentsTable(s)),
      `<div class="part handwriting">El yazısı ile (Okudum, Anladım)<i></i></div>`,
      `<div class="date-sign">${field('Tarih', formatDateTR(c.contractDate || c.registrationDate || new Date()))}${signs('Veli İmzası')}</div>`
    ),
  ].join('')
}

function uniformContract(s: ContractStudent, c: Data): string {
  const on = (v: unknown) => v === true || v === 'true'
  return block(
    title('KİTAP VE FORMA SÖZLEŞMESİ'),
    part(
      'ÖĞRENCİ BİLGİLERİ',
      `<div class="grid">${field('Ad Soyad', `${s.firstName} ${s.lastName}`)}${field('TC Kimlik No', s.tcNumber)}${field('Sınıf', c.studentClass || s.grade, true)}${field('Adres', resolveStudentAddress(c, s), true)}</div>`
    ),
    part('VELİ BİLGİLERİ', parentsTable(s)),
    part(
      'FORMA BİLGİLERİ',
      `<div class="grid">${field('Forma Bedeni', c.uniformSize)}${field('Teslim Tarihi', formatDateTR(c.uniformDeliveryDate || c.deliveryDate))}${field('Teslim Edilecek', Array.isArray(c.uniformItems) ? c.uniformItems.join(', ') : '', true)}</div>`
    ),
    part(
      'ÖDEME DURUMU',
      `<div class="grid">${field('Ödeme Alındı', check(on(c.paymentReceived))).replace('"field"', '"field plain"')}${field('Ödeme Alınmadı', check(on(c.paymentNotReceived))).replace('"field"', '"field plain"')}</div>`
    ),
    signs('Veli İmzası', 'Okul Müdürü İmzası')
  )
}

function mealContract(s: ContractStudent, c: Data): string {
  return block(
    title('YEMEK SÖZLEŞMESİ'),
    part('ÖĞRENCİ BİLGİLERİ', `<div class="grid">${field('Ad Soyad', `${s.firstName} ${s.lastName}`)}${field('TC Kimlik No', s.tcNumber)}</div>`),
    part('VELİ BİLGİLERİ', parentsTable(s)),
    part(
      'YEMEK BİLGİLERİ',
      `<div class="grid">${field('Ödeme Dönemleri', Array.isArray(c.mealPeriods) ? c.mealPeriods.join(', ') : '')}${field('Yemek Ücreti', amount(val(c.mealPrice)))}</div>`
    ),
    signs('Veli İmzası', 'Okul Müdürü İmzası')
  )
}

export function generateCombinedContractHTML(data: {
  student: ContractStudent
  contractTypes: string[]
  mainContractData: Data
  otherContractData: Data
}): string {
  // Sözleşme verisi kullanıcı girdisidir; şablona HTML olarak değil düz metin olarak basılsın
  const student = escapeDeep(data.student)
  const main = escapeDeep(data.mainContractData)
  const other = escapeDeep(data.otherContractData)
  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <title>Tüm Sözleşmeler</title>
  <style>${STYLES}</style>
</head>
<body>
  ${mainContract(student, main)}
  ${data.contractTypes.includes('uniform') ? uniformContract(student, other) : ''}
  ${data.contractTypes.includes('meal') ? mealContract(student, other) : ''}
  <div class="footnote">Bu sözleşmeler elektronik ortamda oluşturulmuş olup, yasal geçerliliği vardır.</div>
</body>
</html>`
}

/** Her sayfanın üstünde logo ve sözleşme kimliği, altında sayfa numarası: ayrılan sayfalar karışmasın */
export function contractPdfOptions(student: { firstName: string; lastName: string }, main: Data): PdfOptions {
  const logo = getSchoolLogoDataUri()
  const info = [`${student.firstName} ${student.lastName}`, pdfAcademicYearLabel(main), main.contractNo ? `Sözleşme No: ${main.contractNo}` : '']
    .filter(Boolean)
    .map((t) => escapeHTML(t))
    .join(' &middot; ')
  const font = "font-family:'Open Sans',Arial,sans-serif;color:#444;"
  return {
    disableGlobalLogo: true,
    printBackground: true,
    margin: { top: '20mm', right: '14mm', bottom: '12mm', left: '14mm' },
    headerTemplate: `<div style="${font}width:100%;margin:0 14mm;padding-bottom:1.5mm;display:flex;align-items:center;justify-content:space-between;font-size:8px;">${logo ? `<img src="${logo}" style="height:13mm;">` : '<span></span>'}<span>${info}</span></div>`,
    footerTemplate: `<div style="${font}width:100%;text-align:center;font-size:8px;">Sayfa <span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
  }
}
