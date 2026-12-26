"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { 
  LayoutDashboard, 
  Users, 
  FileText, 
  BookOpen, 
  UserPlus, 
  LogOut,
  ClipboardCheck,
  ClipboardList,
  Award,
  MapPin,
  MessageSquare,
  Briefcase,
  Target,
  Handshake,
  DoorOpen,
  School,
  GraduationCap,
  Settings,
  Shield,
  UserSearch,
  Contact,
  Calendar,
  Wallet,
  Search,
  ChevronDown,
  Archive,
  History,
  AlertTriangle,
  BarChart3,
} from "lucide-react"
import { useState, useEffect } from "react"
import { UnreadBadge } from "@/components/comms/UnreadBadge"
import {
  checkNavPermission,
  useStaffPermissions,
} from "@/hooks/use-staff-permissions"
import { MobileMenuButton } from "@/components/layout/mobile-menu-button"
import { extraGrantedNavItems } from "@/lib/permissions/nav-catalog"
import { applyNavOrder } from "@/lib/nav-order"
import { useNavOrder } from "@/lib/nav-order-client"
import { NAV_GROUPS, PAGE_DESCRIPTIONS, navGroupOf, type NavGroupId } from "@/lib/nav-groups"
import { bestMatchingHref, hubOfHref } from "@/lib/nav-hubs"
import type { LucideIcon } from "lucide-react"
import { CommandPalette, OPEN_COMMAND_PALETTE_EVENT } from "@/components/layout/CommandPalette"
const COLLAPSED_GROUPS_KEY = "nav_collapsed_groups"

const allNavigation = [
  // 1. Dashboard
  { name: "Ana Sayfa", href: "/", icon: LayoutDashboard, roles: ["admin", "principal", "student_affairs"], excludeRoles: ["counselor", "head_counselor"] },
  // Rehberlik personelinin ana sayfası kendi panosudur
  { name: "Ana Sayfa", href: "/rehberlik", icon: LayoutDashboard, roles: ["counselor", "head_counselor"], strictRoles: true },
  { name: "Finans", href: "/finans", icon: Wallet, roles: ["admin", "principal"], permission: "finance.view" },
  // Randevularım: yalnızca yetkilendirilen personel (aday, teklif, veli ve kayıt yenileme randevuları, veli görüşmeleri)
  { name: "Randevularım", href: "/randevularim", icon: Calendar, roles: [] as string[], permission: "randevularim.view" },
  { name: "Kayıt Yenileme Randevuları", href: "/randevularim/kayit-yenileme", icon: Calendar, roles: [] as string[], permission: "randevularim.view" },
  { name: "İç Haberleşme", href: "/mesajlar", icon: MessageSquare, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor", "teacher"] },
  // 2. Yeni Kayıt
  { name: "Yeni Kayıt", href: "/new-registration", icon: FileText, roles: ["admin", "principal", "student_affairs", "head_counselor"] },
  // 3. Kayıt Yenileme
  { name: "Kayıt Yenileme", href: "/renewal", icon: FileText, roles: ["admin", "principal", "student_affairs", "head_counselor"] },
  { name: "Yenileme Listesi", href: "/renewal/list", icon: FileText, roles: ["admin", "principal", "student_affairs", "head_counselor"] },
  { name: "Yenileme Randevuları", href: "/renewal/randevular", icon: Calendar, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"] },
  { name: "Kayıt İstatistikleri", href: "/renewal/istatistik", icon: BarChart3, roles: ["admin", "principal", "student_affairs", "head_counselor"] },
  // 4. Teklif Görüşmeleri
  { name: "Teklif Görüşmeleri", href: "/teklif-gorusmeleri", icon: Handshake, roles: ["admin", "principal", "student_affairs", "head_counselor"], anyPermission: ["applications.view", "randevularim.view"] },
  // 4b. Aday Öğrenci Tespiti
  { name: "Aday Öğrenci Tespiti", href: "/aday-ogrenci-tespiti", icon: Contact, roles: ["admin", "principal", "student_affairs", "head_counselor"], anyPermission: ["aday_tespit.view", "randevularim.view"] },
  // 5. Veli Görüşmeleri
  { name: "Veli Görüşmeleri", href: "/yonetim/parent-meetings", icon: MessageSquare, roles: ["admin", "principal", "student_affairs"], excludeRoles: ["counselor", "head_counselor"], anyPermission: ["parent_meetings.view", "randevularim.view"] },
  // Rehberlik: görüşme ekleyip düzenledikleri kendi ekranları
  { name: "Veli Görüşmeleri", href: "/rehberlik/veli-gorusmeleri", icon: MessageSquare, roles: ["counselor", "head_counselor"], strictRoles: true },
  // Erken uyarı: risk puanı yüksek öğrenciler ve sınıf karşılaştırması
  { name: "Erken Uyarı", href: "/rehberlik/erken-uyari", icon: AlertTriangle, roles: ["admin", "principal", "counselor", "head_counselor"] },
  // 6. Öğrenci Yönetimi
  // Öğrenci Yönetimi + Öğrenci Panosu tek ekran: liste ve öğrenci kartı (sekmeler yetkiye göre)
  {
    name: "Öğrenciler",
    href: "/students",
    icon: UserPlus,
    roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"],
    anyPermission: ["students.view", "student_dashboard.view"],
  },
  // 7. Personel Yönetimi
  { name: "Personel Yönetimi", href: "/personel", icon: Briefcase, roles: ["admin", "principal", "student_affairs"] },
  { name: "İK Başvuruları", href: "/ik-basvurular", icon: UserSearch, roles: ["admin", "principal", "student_affairs"] },
  { name: "Yetkilendirme", href: "/yonetim/yetkilendirme", icon: Shield, roles: ["admin"], superAdminOnly: true },
  { name: "İşlem Geçmişi", href: "/yonetim/islem-gecmisi", icon: History, roles: ["admin", "principal"], permission: "audit_log.view" },
  {
    name: "Ayarlar",
    href: "/ayarlar",
    icon: Settings,
    roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"],
  },
  {
    name: "Akademik Takvim",
    href: "/yonetim/akademik-takvim",
    icon: Calendar,
    roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"],
  },
  // Neredeyiz
  { name: "Neredeyiz?", href: "/neredeyiz", icon: Target, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"] },
  { name: "Sınıf Yönetimi", href: "/sinif-yonetimi", icon: School, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"] },
  { name: "Derslikler", href: "/derslikler", icon: DoorOpen, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"], permission: "derslikler.view" },
  { name: "Ders Programı", href: "/ders-programi", icon: Calendar, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"] },
  // Öğretmen yoklama ekranı; yalnızca rehberlik rolleri (sayfa diğer rolleri geri gönderir)
  { name: "Yoklama Al", href: "/rehberlik/yoklama", icon: ClipboardList, roles: ["counselor", "head_counselor"], strictRoles: true },
  { name: "Devamsızlık", href: "/devamsizlik", icon: ClipboardList, roles: [] as string[], permission: "attendance.view" },
  { name: "Yoklamalar", href: "/yoklamalar", icon: ClipboardCheck, roles: [] as string[], permission: "attendance_reports.view" },
  { name: "Onay Paneli", href: "/onay-paneli", icon: ClipboardList, roles: ["admin", "principal"] },
  { name: "Bursluluk Başvuruları", href: "/basvurular", icon: ClipboardList, roles: ["admin", "principal", "student_affairs", "head_counselor"] },
  { name: "Bursluluk Arşivi", href: "/basvurular/arsiv", icon: Archive, roles: ["admin", "principal", "student_affairs", "head_counselor"] },
  { name: "Yaz Okulu Başvuruları", href: "/yaz-okulu-basvurular", icon: ClipboardList, roles: ["admin", "principal", "student_affairs", "head_counselor"] },
  { name: "Gezi Yönetimi", href: "/gezi", icon: MapPin, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"] },
  { name: "Kulüp Yönetimi", href: "/clubs", icon: Users, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"] },
  { name: "Faaliyet Yönetimi", href: "/faaliyet-yonetimi", icon: Award, roles: ["admin", "principal", "student_affairs", "counselor", "head_counselor"] },
  { name: "Sınav Yönetimi", href: "/rehberlik/sinavlar", icon: FileText, roles: ["admin", "counselor", "head_counselor"] },
  { name: "Öğrenci Görüşleri", href: "/rehberlik/gorusler", icon: MessageSquare, roles: ["admin", "counselor", "head_counselor"] },
  // Öğretmen menüsü
  { name: "Neredeyiz?", href: "/ogretmen/neredeyiz", icon: Target, roles: ["teacher"] },
  { name: "Ders Programım", href: "/ogretmen/ders-programim", icon: LayoutDashboard, roles: ["teacher"] },
  { name: "Ödevlerim", href: "/ogretmen/odevler", icon: BookOpen, roles: ["teacher"] },
  { name: "Yoklama", href: "/ogretmen/yoklama", icon: ClipboardList, roles: ["teacher"] },
  { name: "Öğrenci Görüşleri", href: "/ogretmen/gorusler", icon: MessageSquare, roles: ["teacher"] },
]

/**
 * Ana kenar menüde kullanıcının görebildiği öğeler (varsayılan sırayla).
 * Ayarlar → Menü düzeni ekranı da aynı listeyi kullanır.
 */
export function useMainNavigation() {
  const [currentRole, setCurrentRole] = useState<string | null>(null)
  const [staffName, setStaffName] = useState<string>("")
  const [staffDepartment, setStaffDepartment] = useState<string | null>(null)
  const permState = useStaffPermissions()

  useEffect(() => {
    if (typeof window === "undefined") return

    const role = localStorage.getItem("auth_role")
    const name = localStorage.getItem("staff_name")
    const department = localStorage.getItem("staff_department")
    setCurrentRole(role)
    setStaffName(name || "Kullanıcı")
    setStaffDepartment(department)
  }, [])

  const hrefToPermission: Record<string, string> = {
    "/": "dashboard.view",
    "/finans": "finance.view",
    "/finans/talepler": "finance.view",
    "/finans/gelir-gider": "finance.view",
    "/finans/yetkiler": "finance.view",
    "/new-registration": "registrations.view",
    "/renewal": "registrations.view",
    "/renewal/list": "registrations.view",
    "/renewal/randevular": "registrations.view",
    "/renewal/istatistik": "registrations.view",
    "/teklif-gorusmeleri": "applications.view",
    "/aday-ogrenci-tespiti": "aday_tespit.view",
    "/yonetim/parent-meetings": "parent_meetings.view",
    "/students": "students.view",
    "/personel": "staff.view",
    "/ik-basvurular": "hr_recruitment.view",
    "/yonetim/ayarlar": "settings.view",
    "/neredeyiz": "neredeyiz.view",
    "/sinif-yonetimi": "classes.view",
    "/ders-programi": "schedules.view",
    "/devamsizlik": "attendance.view",
    "/yoklamalar": "attendance_reports.view",
    "/onay-paneli": "approval_panel.view",
    "/basvurular": "applications.view",
    "/basvurular/arsiv": "applications.view",
    "/yaz-okulu-basvurular": "applications.view",
    "/gezi": "gezi.view",
    "/clubs": "clubs.view",
    "/faaliyet-yonetimi": "activity_events.view",
    "/rehberlik/sinavlar": "exams.view",
    "/rehberlik/gorusler": "student_comments.view",
  }

  const visibleNavigation = allNavigation.filter((item) => {
    if (!currentRole) return false

    const teacherPortal = item.href.startsWith("/ogretmen")
    if (teacherPortal) return false

    // Yalnızca belirli rollerin kendi ekranı (ör. rehberlik panosu): yetki ve sistem yöneticisi kuralı uygulanmaz
    if ((item as { strictRoles?: boolean }).strictRoles) return item.roles.includes(currentRole)
    // Aynı işin başka rol için ayrı ekranı varsa bu roller görmez
    if ((item as { excludeRoles?: string[] }).excludeRoles?.includes(currentRole)) return false

    // İç haberleşme: tüm personelde görünür (hiyerarşi sayfa içinde)
    if (item.href === "/mesajlar") {
      return item.roles.includes(currentRole) || permState.isSuperAdmin
    }

    if (permState.isSuperAdmin) {
      if ((item as { superAdminOnly?: boolean }).superAdminOnly) return true
      return true
    }

    if ((item as { superAdminOnly?: boolean }).superAdminOnly) {
      return false
    }

    const roleAllowed = item.roles.includes(currentRole)
    const anyPermission = (item as { anyPermission?: string[] }).anyPermission
    if (anyPermission) {
      return anyPermission.some((key) => {
        const [module, action] = key.split(".")
        return checkNavPermission(permState, module, action, roleAllowed)
      })
    }
    const perm = (item as { permission?: string }).permission ?? hrefToPermission[item.href]
    if (perm) {
      const [module, action] = perm.split(".")
      return checkNavPermission(permState, module, action, roleAllowed)
    }

    return roleAllowed
  })

  const navigation = [
    ...visibleNavigation,
    ...extraGrantedNavItems({
      permissionKeys: permState.permissionKeys,
      existingHrefs: allNavigation.map((item) => item.href),
      existingModules: Object.values(hrefToPermission).map((perm) => perm.split(".")[0]),
    }),
  ]

  return { navigation, menu: collapseIntoHubs(navigation), currentRole, staffName, staffDepartment }
}

type NavPage = { name: string; href: string; icon: LucideIcon }
export type MenuItem = NavPage & { hubHrefs?: string[] }

/**
 * Aynı gruba (nav-hubs) ait sayfalar menüde tek öğe olur: grubun kullanıcıya görünen ilk
 * sayfasının yerinde, grubun adıyla. Sayfalar arası geçiş sayfa üstündeki sekmelerle yapılır.
 */
function collapseIntoHubs(pages: readonly NavPage[]): MenuItem[] {
  const hrefs = pages.map((page) => page.href)
  const out: MenuItem[] = []
  const hubEntries = new Map<string, MenuItem>()
  for (const page of pages) {
    const hub = hubOfHref(page.href, hrefs)
    if (!hub) {
      out.push(page)
      continue
    }
    const existing = hubEntries.get(hub.id)
    if (existing) {
      existing.hubHrefs!.push(page.href)
      continue
    }
    const entry: MenuItem = { ...page, name: hub.label, hubHrefs: [page.href] }
    hubEntries.set(hub.id, entry)
    out.push(entry)
  }
  // Grup öğesi, grubun sekme sırasındaki ilk görünür sayfasını açar
  for (const entry of hubEntries.values()) {
    const hub = hubOfHref(entry.href, hrefs)
    const first = hub?.tabs.find((tab) => entry.hubHrefs!.includes(tab.href))
    if (first) entry.href = first.href
  }
  return out
}

export function Sidebar() {
  const pathname = usePathname()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { navigation: pages, menu: defaultMenu, currentRole, staffName, staffDepartment } = useMainNavigation()
  const navOrder = useNavOrder()
  const navigation = applyNavOrder(defaultMenu, navOrder, (item) => item.href)

  // Kişisel sıra kaydedilmemişse menü konu başlıklarına göre gruplanır; kayıtlı sıra varsa o sıra aynen gösterilir.
  const grouped = !navOrder || navOrder.length === 0
  const groupedNavigation = NAV_GROUPS.map((group) => ({
    ...group,
    items: navigation.filter((item) => navGroupOf(item.href) === group.id),
  })).filter((group) => group.items.length > 0)

  const [collapsedGroups, setCollapsedGroups] = useState<NavGroupId[]>([])
  useEffect(() => {
    try {
      const raw = localStorage.getItem(COLLAPSED_GROUPS_KEY)
      // İlk açılışta gruplar kapalı gelir (aktif sayfanın grubu her zaman açık); sonrası kişinin tercihi
      setCollapsedGroups(raw ? (JSON.parse(raw) as NavGroupId[]) : NAV_GROUPS.map((g) => g.id))
    } catch {
      /* yoksay */
    }
  }, [])
  const toggleGroup = (id: NavGroupId) => {
    setCollapsedGroups((prev) => {
      const next = prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]
      try {
        localStorage.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify(next))
      } catch {
        /* yoksay */
      }
      return next
    })
  }
  // Etkin öğe: adrese en uzun eşleşen sayfa (ör. /rehberlik/sinavlar'da "Ana Sayfa" /rehberlik değil Sınav Yönetimi).
  // Grup öğesi, gruptaki sayfalardan biri açıkken etkin görünür.
  const activeHref = bestMatchingHref(
    pathname ?? "",
    navigation.flatMap((item) => item.hubHrefs ?? [item.href])
  )
  const isActiveItem = (item: MenuItem) =>
    activeHref != null && (item.hubHrefs ?? [item.href]).includes(activeHref)

  const handleLogout = () => {
    if (confirm("Çıkış yapmak istediğinizden emin misiniz?")) {
      localStorage.removeItem("auth_role")
      localStorage.removeItem("auth_token")
      localStorage.removeItem("staff_id")
      localStorage.removeItem("staff_name")
      localStorage.removeItem("staff_department")
      localStorage.removeItem("ib_viewer_token")
      localStorage.removeItem("ib_viewer_id")
      localStorage.removeItem("ib_viewer_name")
      window.location.href = "/login"
    }
  }

  return (
    <>
      <MobileMenuButton open={mobileMenuOpen} onToggle={() => setMobileMenuOpen(!mobileMenuOpen)} title="Okul Yönetim Sistemi" />
      <CommandPalette pages={pages.map((item) => ({ name: item.name, href: item.href }))} />

      {/* Mobile Overlay */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 backdrop-blur-sm z-40 transition-opacity duration-300"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={cn(
        "flex h-full w-72 flex-col sidebar fixed lg:relative z-50 transition-transform duration-300 ease-in-out",
        mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}>
        {/* Header with Logo */}
        <div className="sidebar-header px-6 py-6">
          <div className="flex items-center gap-4">
            <div className="relative h-14 w-14 flex-shrink-0 bg-white rounded-xl shadow-lg p-2">
              <Image
                src="/logo.png"
                alt="Okul Logosu"
                fill
                sizes="56px"
                className="object-contain rounded-lg"
                priority
              />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold text-white truncate">Levent Kolej</h1>
              <p className="text-xs text-blue-100 mt-0.5">Okul Yönetim Sistemi</p>
            </div>
          </div>
        </div>

        {/* Arama (Ctrl+K) */}
        <div className="px-3 pt-4">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false)
              window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))
            }}
            className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-500 shadow-sm transition hover:border-blue-300 hover:text-blue-600"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span className="flex-1 text-left">Ara: öğrenci, sınıf, sayfa…</span>
            <kbd className="hidden rounded border border-gray-200 bg-gray-50 px-1.5 text-[10px] font-medium text-gray-500 lg:inline">Ctrl K</kbd>
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
          {(grouped ? groupedNavigation : [{ id: "genel" as NavGroupId, label: "", items: navigation }]).map((group) => {
            const hasActive = group.items.some((item) => isActiveItem(item))
            const isOpen = !group.label || hasActive || !collapsedGroups.includes(group.id)
            return (
              <div key={group.id} className={cn(group.label && "pt-2")}>
                {group.label ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400 hover:text-gray-600"
                  >
                    <span className="flex-1 text-left">{group.label}</span>
                    <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !isOpen && "-rotate-90")} aria-hidden="true" />
                  </button>
                ) : null}
                {isOpen &&
                  group.items.map((item) => {
                    const isActive = isActiveItem(item)
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={PAGE_DESCRIPTIONS[item.href]}
                        onClick={() => setMobileMenuOpen(false)}
                        className={cn(
                          "sidebar-nav-item group",
                          isActive && "active"
                        )}
                      >
                        <item.icon
                          className={cn(
                            "h-5 w-5 flex-shrink-0 transition-transform duration-200",
                            isActive ? "text-white" : "text-gray-500 group-hover:text-blue-600"
                          )}
                          aria-hidden="true"
                        />
                        <span className="flex-1">{item.name}</span>
                        {item.href === "/mesajlar" && <UnreadBadge />}
                        {isActive && (
                          <div className="h-2 w-2 bg-white rounded-full shadow-lg animate-pulse" />
                        )}
                      </Link>
                    )
                  })}
              </div>
            )
          })}
        </nav>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gradient-to-br from-gray-50 to-slate-50">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-10 w-10 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold shadow-lg">
              {currentRole === "teacher" ? (
                <GraduationCap className="h-5 w-5" />
              ) : currentRole === "counselor" ? (
                <MessageSquare className="h-5 w-5" />
              ) : currentRole === "principal" ? (
                <Award className="h-5 w-5" />
              ) : (
                <Users className="h-5 w-5" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate">
                {staffName}
              </p>
              <p className="text-xs text-gray-500">
                {currentRole === "admin" && "Yönetici"}
                {currentRole === "principal" && (staffDepartment === "KURUCU" ? "Kurucu" : "Müdür")}
                {currentRole === "student_affairs" && "Öğrenci İşleri"}
                {currentRole === "counselor" && "Rehberlik"}
                {currentRole === "teacher" && "Öğretmen"}
                {!currentRole && "Aktif Oturum"}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            className="w-full mb-3"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4 mr-2" />
            Çıkış Yap
          </Button>
          <div className="text-center pt-3 border-t border-gray-200">
            <p className="text-xs text-gray-500">
              © {new Date().getFullYear()} 
              <span className="font-semibold text-gray-700"> Yakın Boğaz</span>
            </p>
            <p className="text-[10px] text-gray-400 mt-1">v1.0.0</p>
          </div>
        </div>
      </div>
    </>
  )
}
