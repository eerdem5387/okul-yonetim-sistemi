"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { useMainNavigation } from "@/components/layout/sidebar"
import { bestMatchingHref, hubOfHref } from "@/lib/nav-hubs"

/**
 * Menüde tek öğe olarak birleşen sayfaların (nav-hubs) üstündeki sekme çubuğu.
 * Yalnızca kullanıcının görebildiği sayfalar sekme olur; tek sayfa görüyorsa çubuk çıkmaz.
 */
export function SectionTabs() {
  const pathname = usePathname() ?? ""
  const { navigation } = useMainNavigation()
  const visibleHrefs = navigation.map((item) => item.href)

  const current = bestMatchingHref(pathname, visibleHrefs)
  const hub = current ? hubOfHref(current, visibleHrefs) : undefined
  if (!hub) return null

  const seenLabels = new Set<string>()
  const tabs = hub.tabs.filter((tab) => {
    if (!visibleHrefs.includes(tab.href) || seenLabels.has(tab.label)) return false
    seenLabels.add(tab.label)
    return true
  })
  if (tabs.length < 2) return null

  return (
    <nav
      aria-label={hub.label}
      className="border-b border-gray-200 bg-white/90 px-3 backdrop-blur-sm sm:px-6 lg:px-8"
    >
      <div className="flex items-center gap-1 overflow-x-auto py-2">
        <span className="mr-2 hidden shrink-0 text-xs font-semibold uppercase tracking-wide text-gray-400 sm:inline">
          {hub.label}
        </span>
        {tabs.map((tab) => {
          const active = tab.href === current
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                active
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-gray-600 hover:bg-blue-50 hover:text-blue-700"
              )}
            >
              {tab.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
