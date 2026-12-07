import { isPrimarySystemAdminStaffId } from "@/lib/permissions/system-admin"

/**
 * Öğrencinin "ilan edilen ücret" (announcedTuitionFee) ve "öğrenci ücreti" (studentTuitionFee)
 * alanlarını yalnızca kurucu ve sistem yöneticisi düzenleyebilir. Öğrenci Yönetimi'nde tam
 * yetkisi olanlar (ör. baş rehberlik, müdür) bu alanları değiştiremez.
 * Sunucu ve arayüz aynı kuralı kullanır; istemci tarafında yalnızca görünüm içindir.
 */
export function canEditTuitionFees(
  department: string | null | undefined,
  staffId?: string | null
): boolean {
  if (isPrimarySystemAdminStaffId(staffId)) return true
  return department === "SUPER_ADMIN" || department === "KURUCU"
}

/** Tarayıcıda oturumdaki personel için (localStorage) */
export function canEditTuitionFeesInBrowser(): boolean {
  if (typeof window === "undefined") return false
  return canEditTuitionFees(localStorage.getItem("staff_department"), localStorage.getItem("staff_id"))
}
