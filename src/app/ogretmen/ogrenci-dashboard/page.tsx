import { redirect } from "next/navigation"

/**
 * Öğretmenin ayrı öğrenci panosu kaldırıldı. Öğretmen yoklama ve görüşü kendi ekranlarından girer;
 * Öğrenci Panosu yetkisi verilen öğretmen ortak panoyu (/ogrenci-dashboard) menüden açar.
 */
export default function OgretmenOgrenciDashboardRedirect() {
  redirect("/ogretmen")
}
