/** Modülde herhangi bir işlem açıksa menü ve sayfa için görüntüleme de açık sayılır. */

export function hasAnyModulePermission(
  keys: readonly string[] | null | undefined,
  moduleId: string
): boolean {
  if (!keys?.length || !moduleId) return false
  const prefix = `${moduleId}.`
  return keys.some((key) => key.startsWith(prefix))
}

export function implyViewKeys(keys: Set<string>): void {
  const modules = new Set<string>()
  for (const key of keys) {
    const dot = key.indexOf(".")
    if (dot > 0) modules.add(key.slice(0, dot))
  }
  for (const moduleId of modules) {
    if (moduleId === "permissions") continue
    keys.add(`${moduleId}.view`)
  }
}

/** Daha özel önek önce gelmeli (startsWith eşleşmesinde ilk uzun eşleşme kullanılır). */
const PATH_MODULE_PREFIXES: Array<{ prefix: string; module: string }> = [
  { prefix: "/faaliyet-yonetimi/personel-istatistik", module: "activity_staff_stats" },
  { prefix: "/personel/gorusmeler", module: "hr_retention" },
  { prefix: "/personel/izinler", module: "hr" },
  { prefix: "/personel/nobet", module: "hr" },
  { prefix: "/personel/dashboard", module: "hr" },
  { prefix: "/faaliyet-yonetimi", module: "activity_events" },
  { prefix: "/faaliyet-ekle", module: "activity_events" },
  { prefix: "/rehberlik/sinavlar", module: "exams" },
  { prefix: "/rehberlik/gorusler", module: "student_comments" },
  { prefix: "/rehberlik/erken-uyari", module: "students" },
  { prefix: "/yonetim/parent-meetings", module: "parent_meetings" },
  { prefix: "/yonetim/akademik-takvim", module: "academic_calendar" },
  { prefix: "/yonetim/akademik-takvim", module: "settings" },
  { prefix: "/yonetim/ayarlar", module: "settings" },
  { prefix: "/yonetim/islem-gecmisi", module: "audit_log" },
  { prefix: "/yonetim/sms", module: "settings" },
  { prefix: "/yonetim/mobil-surum", module: "settings" },
  { prefix: "/yonetim/eposta", module: "settings" },
  { prefix: "/yonetim/sorumluluk-kurallari", module: "duties" },
  { prefix: "/new-registration", module: "registrations" },
  { prefix: "/edit-new-registration", module: "registrations" },
  { prefix: "/aday-ogrenci-tespiti", module: "aday_tespit" },
  { prefix: "/teklif-gorusmeleri", module: "applications" },
  // Randevularım modülü bu ekranları da içerir
  { prefix: "/yonetim/parent-meetings", module: "randevularim" },
  { prefix: "/aday-ogrenci-tespiti", module: "randevularim" },
  { prefix: "/teklif-gorusmeleri", module: "randevularim" },
  { prefix: "/randevularim", module: "randevularim" },
  { prefix: "/yaz-okulu-basvurular", module: "applications" },
  { prefix: "/ik-basvurular", module: "hr_recruitment" },
  { prefix: "/sinif-yonetimi", module: "classes" },
  { prefix: "/derslikler", module: "derslikler" },
  { prefix: "/ders-programi", module: "schedules" },
  { prefix: "/devamsizlik", module: "attendance" },
  { prefix: "/yoklamalar", module: "attendance_reports" },
  { prefix: "/veli-gorusmeleri", module: "parent_meetings" },
  { prefix: "/onay-paneli", module: "approval_panel" },
  { prefix: "/finans", module: "finance" },
  { prefix: "/kartli-odeme/urunler", module: "wallet_products" },
  { prefix: "/kartli-odeme/raporlar", module: "wallet_reports" },
  { prefix: "/kartli-odeme", module: "wallet" },
  { prefix: "/edit-renewal", module: "registrations" },
  { prefix: "/students", module: "students" },
  // Öğrenciler ekranı Öğrenci Panosu yetkisiyle de açılır (yönetim sekmeleri gizli)
  { prefix: "/students", module: "student_dashboard" },
  { prefix: "/personel", module: "staff" },
  { prefix: "/renewal", module: "registrations" },
  { prefix: "/history", module: "registrations" },
  { prefix: "/neredeyiz", module: "neredeyiz" },
  { prefix: "/basvurular", module: "applications" },
  { prefix: "/clubs", module: "clubs" },
  { prefix: "/gezi", module: "gezi" },
]

export function modulesForPath(pathname: string | null | undefined): string[] {
  if (!pathname) return []
  const matches = PATH_MODULE_PREFIXES.filter(
    (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)
  )
  return [...new Set(matches.map((entry) => entry.module))]
}

/** İç haberleşme: yetki matrisinden bağımsız; hiyerarşi UI/API yeteneklerinde. */
export function isCommsPublicPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return (
    pathname === "/mesajlar" ||
    pathname.startsWith("/mesajlar/") ||
    pathname === "/veli/mesajlar" ||
    pathname.startsWith("/veli/mesajlar/")
  )
}

export function canAccessPathByPermission(
  pathname: string | null | undefined,
  keys: readonly string[] | null | undefined
): boolean {
  if (!pathname) return false
  if (isCommsPublicPath(pathname)) return true
  if (!keys?.length) return false
  return modulesForPath(pathname).some((moduleId) =>
    hasAnyModulePermission(keys, moduleId)
  )
}
