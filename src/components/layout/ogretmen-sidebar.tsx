"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { CommandPalette } from "@/components/layout/CommandPalette"
import {
  Home,
  BookOpen,
  ClipboardList,
  MessageSquare,
  Calendar,
  LogOut,
  ChevronLeft,
  ChevronRight,
  User,
  GraduationCap,
  Target,
  MapPin,
  Award,
  Plus,
  CalendarOff,
  Users,
  Settings,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { UnreadBadge } from "@/components/comms/UnreadBadge"
import { checkNavPermission, useStaffPermissions } from "@/hooks/use-staff-permissions"
import { MobileMenuButton } from "@/components/layout/mobile-menu-button"
import { extraGrantedNavItems } from "@/lib/permissions/nav-catalog"
import { applyNavOrder } from "@/lib/nav-order"
import { useNavOrder } from "@/lib/nav-order-client"

interface OgretmenSidebarProps {
  className?: string
}

type NavItem = {
  name: string
  href: string
  icon: LucideIcon
  module: string
  action: string
}

const ALL_NAV: NavItem[] = [
  { name: "Ana Sayfa", href: "/ogretmen", icon: Home, module: "dashboard", action: "view" },
  { name: "İç Haberleşme", href: "/mesajlar", icon: MessageSquare, module: "messaging", action: "view" },
  { name: "Neredeyiz?", href: "/ogretmen/neredeyiz", icon: Target, module: "neredeyiz", action: "view" },
  // Kendi programı — schedules yetkisinden bağımsız (yönetim sayfası /ders-programi ayrı)
  { name: "Ders Programım", href: "/ogretmen/ders-programim", icon: Calendar, module: "dashboard", action: "view" },
  { name: "Ödev Yönetimi", href: "/ogretmen/odevler", icon: BookOpen, module: "homework", action: "view" },
  { name: "Yoklama Al", href: "/ogretmen/yoklama", icon: ClipboardList, module: "attendance", action: "view" },
  { name: "Öğrenci Görüşleri", href: "/ogretmen/gorusler", icon: MessageSquare, module: "student_comments", action: "view" },
  // Öğretmenin ayrı panosu kaldırıldı; yetki verilen öğretmen ortak Öğrenci Panosu'nu görür
  { name: "Öğrenci Panosu", href: "/ogrenci-dashboard", icon: GraduationCap, module: "student_dashboard", action: "view" },
  { name: "İzinlerim", href: "/ogretmen/izinlerim", icon: CalendarOff, module: "hr", action: "view" },
  { name: "Gezi Yönetimi", href: "/ogretmen/gezi-yonetimi", icon: MapPin, module: "gezi", action: "view" },
  { name: "Faaliyet Yönetimi", href: "/ogretmen/faaliyet-yonetimi", icon: Award, module: "activity_events", action: "view" },
  { name: "Faaliyet Ekle", href: "/faaliyet-ekle", icon: Plus, module: "activity_events", action: "create" },
  { name: "Kulüplerim", href: "/ogretmen/kulupler", icon: Users, module: "clubs", action: "view" },
  { name: "Ayarlar", href: "/ogretmen/ayarlar", icon: Settings, module: "dashboard", action: "view" },
]

/**
 * Öğretmen kenar menüsünde görünen öğeler (varsayılan sırayla).
 * Ayarlar → Menü düzeni ekranı da aynı listeyi kullanır.
 */
export function useTeacherNavigation() {
  const permState = useStaffPermissions()
  return useMemo(() => {
    const visible = ALL_NAV.filter((item) => {
      // Atanmış kulüpler öğretmen menüsünde her zaman görünür (yoksa boş durum gösterilir).
      if (item.href === "/ogretmen/kulupler") return true
      if (item.href === "/ogretmen/ders-programim") return true
      // İç haberleşme: yetki matrisinden bağımsız
      if (item.href === "/mesajlar") return true
      // Kişisel ayarlar herkese açık
      if (item.href === "/ogretmen/ayarlar") return true
      return checkNavPermission(permState, item.module, item.action, true)
    })
    const extras = extraGrantedNavItems({
      permissionKeys: permState.permissionKeys,
      existingHrefs: ALL_NAV.map((item) => item.href),
      existingModules: ALL_NAV.map((item) => item.module),
    }).map((item) => ({ ...item, action: "view" }))
    return [...visible, ...extras]
  }, [permState])
}

export default function OgretmenSidebar({ className }: OgretmenSidebarProps) {
  const pathname = usePathname()
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const [staffName, setStaffName] = useState("")
  const [staffSubject, setStaffSubject] = useState("")
  const permState = useStaffPermissions()

  useEffect(() => {
    if (typeof window !== "undefined") {
      const name = localStorage.getItem("staff_name") || "Öğretmen"
      setStaffName(name)
      if (permState.me?.subject) setStaffSubject(permState.me.subject)
    }
  }, [permState.me?.subject])

  useEffect(() => {
    setIsMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!isMobileOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [isMobileOpen])

  const defaultNavigation = useTeacherNavigation()
  const navOrder = useNavOrder()
  const navigation = applyNavOrder(defaultNavigation, navOrder, (item) => item.href)

  const handleLogout = () => {
    if (confirm("Çıkış yapmak istediğinizden emin misiniz?")) {
      localStorage.removeItem("auth_role")
      localStorage.removeItem("auth_token")
      localStorage.removeItem("staff_id")
      localStorage.removeItem("staff_name")
      localStorage.removeItem("staff_department")
      window.location.href = "/login"
    }
  }

  return (
    <>
      <MobileMenuButton open={isMobileOpen} onToggle={() => setIsMobileOpen(!isMobileOpen)} />
      <CommandPalette pages={navigation.map((item) => ({ name: item.name, href: item.href }))} />

      {isMobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 z-40"
          onClick={() => setIsMobileOpen(false)}
          aria-hidden
        />
      )}

      <div
        className={cn(
          "flex flex-col bg-gradient-to-b from-blue-600 via-indigo-600 to-purple-600 text-white transition-all duration-300 ease-in-out border-r border-blue-700 z-50",
          "fixed inset-y-0 left-0 h-[100dvh] lg:relative lg:h-screen lg:z-40",
          isCollapsed ? "lg:w-20" : "lg:w-64",
          "w-[min(18rem,88vw)]",
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          className
        )}
      >
        <div className="p-4 border-b border-blue-700/50 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between">
            <div className={cn("flex items-center gap-3", isCollapsed && "lg:hidden")}>
              <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center backdrop-blur-sm">
                <User className="h-6 w-6 text-white" />
              </div>
              <div>
                <h2 className="text-lg font-bold">Öğretmen Paneli</h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="hidden lg:inline-flex p-2 rounded-lg hover:bg-white/10 transition-colors"
              aria-label={isCollapsed ? "Menüyü genişlet" : "Menüyü daralt"}
            >
              {isCollapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={() => setIsMobileOpen(false)}
              className="lg:hidden p-2 rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Menüyü kapat"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto overscroll-contain custom-scrollbar">
          {navigation.map((item) => {
            const isActive =
              item.href === "/ogretmen/faaliyet-yonetimi"
                ? pathname === item.href ||
                  pathname?.startsWith("/ogretmen/faaliyet-yonetimi") ||
                  pathname?.startsWith("/ogretmen/ib-yonetimi") ||
                  pathname?.startsWith("/faaliyet-yonetimi")
                : pathname === item.href ||
                  (item.href !== "/ogretmen" && pathname?.startsWith(item.href))
            return (
              <Link
                key={`${item.href}-${item.name}`}
                href={item.href}
                onClick={() => setIsMobileOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-3 py-3 min-h-11 rounded-xl transition-all duration-200 touch-manipulation",
                  isActive
                    ? "bg-white/20 text-white shadow-lg backdrop-blur-sm"
                    : "hover:bg-white/10 text-white/90 active:bg-white/15"
                )}
              >
                <item.icon className="h-5 w-5 flex-shrink-0" />
                <span
                  className={cn(
                    "font-medium truncate flex-1",
                    isCollapsed && "lg:hidden"
                  )}
                >
                  {item.name}
                </span>
                {item.href === "/mesajlar" && (
                  <span className={cn(isCollapsed && "lg:hidden")}>
                    <UnreadBadge />
                  </span>
                )}
              </Link>
            )
          })}
        </nav>

        <div className="p-4 border-t border-blue-700/50 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className={cn("mb-3 p-3 bg-white/10 rounded-lg backdrop-blur-sm", isCollapsed && "lg:hidden")}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-400 to-indigo-500 rounded-full flex items-center justify-center shadow-lg">
                <span className="text-sm font-bold text-white">
                  {staffName
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .toUpperCase()
                    .slice(0, 2)}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-white truncate">{staffName}</p>
                {staffSubject && (
                  <span className="inline-block px-2 py-0.5 text-xs bg-white/20 rounded-full mt-1">
                    {staffSubject}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className={cn("mb-3 hidden justify-center", isCollapsed && "lg:flex")}>
            <div className="w-10 h-10 bg-gradient-to-br from-blue-400 to-indigo-500 rounded-full flex items-center justify-center shadow-lg">
              <span className="text-xs font-bold text-white">
                {staffName
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .toUpperCase()
                  .slice(0, 2)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className={cn(
              "flex items-center gap-3 px-3 py-3 min-h-11 rounded-xl hover:bg-white/10 transition-colors w-full touch-manipulation",
              "text-white/90 hover:text-white"
            )}
          >
            <LogOut className="h-5 w-5 flex-shrink-0" />
            <span className={cn("font-medium", isCollapsed && "lg:hidden")}>Çıkış Yap</span>
          </button>
        </div>
      </div>
    </>
  )
}
