import type { StaffDepartment } from "@prisma/client"
import { ADMIN_ONLY_PERMISSION_MODULE_ID, PERMISSION_MODULES, permissionKey, type PermissionAction } from "./constants"

/**
 * Departman varsayılan yetkileri — StaffPermission kaydı olmadan açık.
 * Yetkilendirme ekranında işaretli görünür; süper yönetici işareti kaldırırsa
 * granted=false satırı yazılır ve varsayılan o kişi için kapanır.
 * (Prisma'sız: hem sunucu hem tarayıcı kullanabilir.)
 */

export type DefaultPermission = { module: string; action: PermissionAction }

function grantActions(module: string, actions: PermissionAction[]): DefaultPermission[] {
  return actions.map((action) => ({ module, action }))
}

const VIEW_CREATE_EDIT: PermissionAction[] = ["view", "create", "edit"]

/**
 * Öğretmen rolündeki herkese otomatik açık modüller (StaffPermission kaydı gerekmez):
 * İç Haberleşme, Neredeyiz?, Faaliyet Yönetimi, Yoklama Al, Öğrenci Görüşleri.
 * "Ders Programım" (kendi programı) menüde yetkiden bağımsız gösterilir.
 * Bunların dışındaki her modül (ödevler, öğrenci dashboard, gezi, izinler, okul ders
 * programı yönetimi …) yetkilendirme ekranından elle verilir. Silme / onaylama /
 * dışa aktarma bilerek yok.
 */
const TEACHER_DEFAULT_PERMISSIONS: DefaultPermission[] = [
  // Öğretmen paneli ana sayfası
  { module: "dashboard", action: "view" },
  { module: "messaging", action: "view" },
  ...grantActions("neredeyiz", VIEW_CREATE_EDIT),
  ...grantActions("activity_events", VIEW_CREATE_EDIT),
  ...grantActions("attendance", VIEW_CREATE_EDIT),
  ...grantActions("student_comments", VIEW_CREATE_EDIT),
]

/** Modülün matristeki tüm işlemleri (tam yetki) */
function allActions(moduleId: string): DefaultPermission[] {
  const mod = PERMISSION_MODULES.find((m) => m.id === moduleId)
  if (!mod) throw new Error(`Bilinmeyen yetki modülü: ${moduleId}`)
  return grantActions(mod.id, mod.actions)
}

/**
 * Rehberlik ve baş rehberlik: aşağıdaki modüllerde tam yetki (görüntüle/oluştur/düzenle/sil/dışa aktar/onayla).
 * İç haberleşme yalnızca görüntüleme — resmi gönderim kurucu / müdürde.
 * Öğrenci ücret alanları (ilan edilen / öğrenci ücreti) students.edit ile değil,
 * yalnızca kurucu ve sistem yöneticisi tarafından düzenlenir (bkz. lib/students/tuition-access).
 */
const GUIDANCE_FULL_MODULES = [
  "students", // Öğrenci Yönetimi
  "student_dashboard", // Öğrenci Panosu
  "registrations", // Yeni Kayıt, Kayıt Yenileme
  "academic_calendar",
  "clubs",
  "schedules", // Ders Programı (okul geneli)
  "neredeyiz",
  "classes", // Sınıf Yönetimi
  "derslikler",
  "activity_events",
  "applications", // Bursluluk, Yaz Okulu, Teklif Görüşmeleri
  "aday_tespit",
  "parent_meetings",
  "attendance", // Yoklama Al, Devamsızlık
  "gezi",
  "student_comments",
] as const

const GUIDANCE_DEFAULT_PERMISSIONS: DefaultPermission[] = [
  // Rehberlik paneli ana sayfası
  { module: "dashboard", action: "view" },
  { module: "messaging", action: "view" },
  ...GUIDANCE_FULL_MODULES.flatMap((m) => allActions(m)),
]

/**
 * Departman varsayılanları — hem sunucu kontrolü (hasPermission) hem menü
 * (getEffectivePermissionKeys) bu tek listeyi kullanır. Açıkça granted=false
 * yazılmış bir StaffPermission satırı varsayılanı kapatır.
 */
export const DEFAULT_DEPARTMENT_PERMISSIONS: Partial<Record<StaffDepartment, DefaultPermission[]>> = {
  OGRETMEN: TEACHER_DEFAULT_PERMISSIONS,
  REHBERLIK: GUIDANCE_DEFAULT_PERMISSIONS,
  BAS_REHBERLIK: GUIDANCE_DEFAULT_PERMISSIONS,
  // Kurucu: finans paneli varsayılan açık
  KURUCU: [
    { module: "finance", action: "view" },
    { module: "finance", action: "approve" },
    { module: "wallet_reports", action: "view" },
    { module: "wallet_reports", action: "export" },
  ],
  // Öğrenci işleri: bakiye yükleme, iptal, kart işlemleri. Onay/düzeltme/iade ikinci kişide (approve).
  OGRENCI_ISLERI: [
    { module: "wallet", action: "view" },
    { module: "wallet", action: "create" },
    { module: "wallet", action: "edit" },
    { module: "wallet", action: "export" },
  ],
  // Muhasebe: yükleme onayı, düzeltme, iade ve raporlar
  MUHASEBE: [
    { module: "wallet", action: "view" },
    { module: "wallet", action: "approve" },
    { module: "wallet", action: "export" },
    { module: "wallet_reports", action: "view" },
    { module: "wallet_reports", action: "export" },
  ],
}

/** Departmanın varsayılan yetki anahtarları (ör. "students.edit") */
export function departmentDefaultKeys(department: StaffDepartment | string | null | undefined): Set<string> {
  const list = DEFAULT_DEPARTMENT_PERMISSIONS[department as StaffDepartment] ?? []
  return new Set(
    list
      .filter((p) => p.module !== ADMIN_ONLY_PERMISSION_MODULE_ID)
      .map((p) => permissionKey(p.module, p.action))
  )
}
