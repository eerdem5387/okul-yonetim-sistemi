"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  User,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Users,
  MessageSquare,
  CalendarCheck,
  BookOpen,
  MessagesSquare,
  NotebookPen,
  Wallet,
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { UnreadBadge } from "@/components/comms/UnreadBadge"
import { MobileMenuButton } from "@/components/layout/mobile-menu-button"
import { resetVeliStudents, useVeliStudent } from "@/components/veli/use-veli-student"

interface VeliSidebarProps {
  className?: string
}

/** Mobil uygulamadaki veli sekmeleriyle aynı sıra (mobil: src/navigation/menu.ts → parentMenu). */
const NAVIGATION = [
  { name: "Öğrencim", href: "/veli/panel", icon: User, match: ["/veli/panel"] },
  { name: "Yoklama", href: "/veli/yoklama", icon: CalendarCheck, match: ["/veli/yoklama"] },
  { name: "Etüt geçmişi", href: "/veli/etutler", icon: NotebookPen, match: ["/veli/etutler"] },
  { name: "Ödev ve sınav", href: "/veli/odevler", icon: BookOpen, match: ["/veli/odevler", "/veli/sinavlar"] },
  { name: "İç Haberleşme", href: "/veli/mesajlar", icon: MessageSquare, match: ["/veli/mesajlar"] },
  { name: "Görüşler", href: "/veli/gorusler", icon: MessagesSquare, match: ["/veli/gorusler"] },
  { name: "Kulüpler", href: "/parent", icon: Users, match: ["/parent"] },
]

/** Kartlı ödeme açıkken eklenir (mobil: parentWalletItem) */
const WALLET_ITEM = { name: "Cüzdan", href: "/veli/cuzdan", icon: Wallet, match: ["/veli/cuzdan"] }

export default function VeliSidebar({ className }: VeliSidebarProps) {
  const pathname = usePathname()
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const veli = useVeliStudent()
  const [savedName, setSavedName] = useState("")
  const [walletOn, setWalletOn] = useState(false)

  useEffect(() => {
    fetch("/api/parents/wallet/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setWalletOn(d?.enabled === true))
      .catch(() => {})
  }, [])

  useEffect(() => {
    setSavedName(localStorage.getItem("student_name") || "Öğrenci")
  }, [])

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

  const studentName = veli.active ? `${veli.active.firstName} ${veli.active.lastName}` : savedName
  const studentMeta = [veli.active?.class?.name ?? veli.active?.grade, veli.students.length > 1 ? `${veli.students.length} öğrenci` : null]
    .filter(Boolean)
    .join(" · ")
  const initials = studentName
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .toLocaleUpperCase("tr-TR")
    .slice(0, 2)

  const handleLogout = () => {
    if (confirm("Çıkış yapmak istediğinizden emin misiniz?")) {
      for (const key of [
        "auth_role",
        "auth_token",
        "parent_id",
        "parent_name",
        "parent_relation",
        "student_id",
        "student_name",
        "student_tc",
      ]) {
        localStorage.removeItem(key)
      }
      resetVeliStudents()
      window.location.href = "/veli-login"
    }
  }

  return (
    <>
      <MobileMenuButton open={isMobileOpen} onToggle={() => setIsMobileOpen(!isMobileOpen)} title={studentName || "Veli Paneli"} />

      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/50" onClick={() => setIsMobileOpen(false)} aria-hidden />
      )}

      <div
        className={cn(
          "z-50 flex flex-col border-r border-emerald-700 bg-gradient-to-b from-green-600 via-emerald-600 to-teal-600 text-white transition-all duration-300 ease-in-out",
          "fixed inset-y-0 left-0 h-[100dvh] lg:relative lg:z-40 lg:h-screen",
          isCollapsed ? "lg:w-20" : "lg:w-64",
          "w-[min(18rem,88vw)]",
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          className
        )}
      >
        {/* Başlık */}
        <div className="border-b border-emerald-700/50 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between">
            <div className={cn("flex items-center gap-3", isCollapsed && "lg:hidden")}>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/20">
                <User className="h-6 w-6 text-white" />
              </div>
              <h2 className="text-lg font-bold">Veli Paneli</h2>
            </div>
            <button
              type="button"
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="hidden rounded-lg p-2 transition-colors hover:bg-white/10 lg:block"
              aria-label={isCollapsed ? "Menüyü genişlet" : "Menüyü daralt"}
            >
              {isCollapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={() => setIsMobileOpen(false)}
              className="rounded-lg p-2 transition-colors hover:bg-white/10 lg:hidden"
              aria-label="Menüyü kapat"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Menü */}
        <nav className="flex-1 space-y-1 overflow-y-auto overscroll-contain p-3">
          {(walletOn ? [...NAVIGATION, WALLET_ITEM] : NAVIGATION).map((item) => {
            const isActive = item.match.some((m) => pathname === m || pathname?.startsWith(`${m}/`))
            return (
              <Link
                key={item.href}
                href={item.href}
                title={isCollapsed ? item.name : undefined}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-lg px-4 py-2.5 transition-all duration-200",
                  isActive ? "bg-white/20 text-white shadow-lg" : "text-white/90 hover:bg-white/10"
                )}
              >
                <item.icon className="h-5 w-5 flex-shrink-0" />
                <span className={cn("flex-1 truncate font-medium", isCollapsed && "lg:hidden")}>{item.name}</span>
                {item.href === "/veli/mesajlar" ? (
                  <span className={cn(isCollapsed && "lg:hidden")}>
                    <UnreadBadge />
                  </span>
                ) : null}
              </Link>
            )
          })}
        </nav>

        {/* Alt: öğrenci bilgisi + çıkış */}
        <div className="border-t border-emerald-700/50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className={cn("mb-3 rounded-lg bg-white/10 p-3", isCollapsed && "lg:hidden")}>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
                <span className="text-sm font-bold text-white">{initials}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{studentName}</p>
                <p className="truncate text-xs text-white/80">{studentMeta || "Öğrenci"}</p>
              </div>
            </div>
          </div>
          {isCollapsed ? (
            <div className="mb-3 hidden justify-center lg:flex">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
                <span className="text-xs font-bold text-white">{initials}</span>
              </div>
            </div>
          ) : null}
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-4 py-2.5 text-white/90 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-5 w-5 flex-shrink-0" />
            <span className={cn("font-medium", isCollapsed && "lg:hidden")}>Çıkış Yap</span>
          </button>
        </div>
      </div>
    </>
  )
}
