/**
 * Menü sadeleştirme: aynı işin parçası olan sayfalar menüde tek öğe olarak görünür,
 * sayfaların üstünde sekme çubuğuyla birbirine bağlanır.
 *
 * Yalnızca görünümü etkiler. Sayfaların adresleri, API'leri ve yetkileri aynen kalır;
 * bir sekme, kullanıcı o sayfayı zaten görebiliyorsa görünür (kural `sidebar.tsx` içinde).
 */

export type NavHubId =
  | "kayit"
  | "randevularim"
  | "basvurular"
  | "yoklama"
  | "gorusmeler"
  | "personel"
  | "ders-programi"
  | "ayarlar"

export type NavHub = {
  id: NavHubId
  /** Menüde görünen ad */
  label: string
  /** Sekme çubuğunda her sayfanın kısa adı (href → ad), sekme sırası bu sıradır */
  tabs: { href: string; label: string }[]
  /** Grup yalnızca bu sayfayı görebilenlerde kurulur; diğerlerinde sayfalar menüde tek tek kalır */
  requires?: string
}

export const NAV_HUBS: NavHub[] = [
  {
    id: "kayit",
    label: "Kayıt İşlemleri",
    tabs: [
      { href: "/new-registration", label: "Yeni Kayıt" },
      { href: "/renewal", label: "Kayıt Yenileme" },
      { href: "/renewal/list", label: "Yenileme Listesi" },
      { href: "/renewal/randevular", label: "Randevular" },
      { href: "/renewal/istatistik", label: "İstatistikler" },
    ],
  },
  {
    id: "randevularim",
    label: "Randevularım",
    requires: "/randevularim",
    tabs: [
      { href: "/randevularim", label: "Randevularım" },
      { href: "/aday-ogrenci-tespiti", label: "Aday Öğrenci Tespiti" },
      { href: "/teklif-gorusmeleri", label: "Teklif Görüşmeleri" },
      { href: "/randevularim/kayit-yenileme", label: "Kayıt Yenileme Randevuları" },
      // Randevularım yetkisi olmayanlarda "Görüşmeler" grubunda kalır
      { href: "/rehberlik/veli-gorusmeleri", label: "Veli Görüşmeleri" },
      { href: "/yonetim/parent-meetings", label: "Veli Görüşmeleri" },
    ],
  },
  {
    id: "basvurular",
    label: "Başvurular",
    tabs: [
      { href: "/basvurular", label: "Bursluluk" },
      { href: "/basvurular/arsiv", label: "Bursluluk Arşivi" },
      { href: "/yaz-okulu-basvurular", label: "Yaz Okulu" },
    ],
  },
  {
    id: "yoklama",
    label: "Yoklama",
    tabs: [
      { href: "/rehberlik/yoklama", label: "Yoklama Al" },
      { href: "/devamsizlik", label: "Devamsızlık" },
      { href: "/yoklamalar", label: "Yoklama Raporları" },
    ],
  },
  {
    id: "gorusmeler",
    label: "Görüşmeler",
    tabs: [
      { href: "/rehberlik/veli-gorusmeleri", label: "Veli Görüşmeleri" },
      { href: "/yonetim/parent-meetings", label: "Veli Görüşmeleri" },
      { href: "/rehberlik/gorusler", label: "Öğrenci Görüşleri" },
      { href: "/rehberlik/erken-uyari", label: "Erken Uyarı" },
    ],
  },
  {
    id: "personel",
    label: "Personel",
    tabs: [
      { href: "/personel", label: "Personel" },
      { href: "/personel/izinler", label: "İzinler" },
      { href: "/personel/gorusmeler", label: "Personel Görüşmeleri" },
      { href: "/ik-basvurular", label: "İK Başvuruları" },
    ],
  },
  {
    id: "ders-programi",
    label: "Ders Programı",
    tabs: [
      { href: "/ders-programi", label: "Ders Programı" },
      { href: "/onay-paneli", label: "Onay Bekleyenler" },
    ],
  },
  {
    id: "ayarlar",
    label: "Ayarlar",
    tabs: [
      { href: "/ayarlar", label: "Ayarlar" },
      { href: "/yonetim/yetkilendirme", label: "Yetkilendirme" },
      { href: "/yonetim/islem-gecmisi", label: "İşlem Geçmişi" },
    ],
  },
]

/**
 * Bir menü sayfasının, kullanıcının görebildiği sayfalara göre bağlı olduğu grup (yoksa tek başına menü
 * öğesidir). Sayfa iki grupta da varsa kurulabilen ilk grup geçerlidir.
 */
export function hubOfHref(href: string, visibleHrefs: readonly string[]): NavHub | undefined {
  return NAV_HUBS.find((hub) => hub.tabs.some((tab) => tab.href === href) && (!hub.requires || visibleHrefs.includes(hub.requires)))
}

export function hubTabLabel(href: string): string | undefined {
  return NAV_HUBS.flatMap((hub) => hub.tabs).find((tab) => tab.href === href)?.label
}

/** Adres bu sayfaya mı ait (alt sayfaları dahil)? */
export function pathMatchesHref(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/"
  return pathname === href || pathname.startsWith(`${href}/`)
}

/**
 * Verilen sayfalar arasından adrese en iyi uyanı seçer (en uzun eşleşme:
 * /basvurular/arsiv, /basvurular'dan önce gelir).
 */
export function bestMatchingHref(pathname: string, hrefs: readonly string[]): string | undefined {
  let best: string | undefined
  for (const href of hrefs) {
    if (pathMatchesHref(pathname, href) && (!best || href.length > best.length)) best = href
  }
  return best
}
