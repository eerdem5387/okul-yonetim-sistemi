import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Puppeteer + Sparticuz Chromium must stay external (Vercel serverless PDF)
  serverExternalPackages: ["puppeteer-core", "@sparticuz/chromium"],
  // Optik sınav: CSV ve hazır form şablonları çalışma anında dosyadan okunuyor; pakete dahil edilmeli
  outputFileTracingIncludes: {
    "/api/exams/[id]/import": ["./packages/exam-import-contract/*.csv"],
    "/api/exam-scan-templates": ["./packages/exam-import-contract/templates/*.json"],
  },
  // Menü sadeleştirme: birleşen/kopya ekranların eski adresleri (yer imleri, bildirim bağlantıları)
  async redirects() {
    return [
      // Öğrenci Panosu → Öğrenciler (öğrenci seçiliyse doğrudan öğrenci kartı)
      {
        source: "/ogrenci-dashboard",
        has: [{ type: "query", key: "studentId", value: "(?<sid>[^&]+)" }],
        destination: "/students/:sid",
        permanent: false,
      },
      { source: "/ogrenci-dashboard", destination: "/students", permanent: false },
      { source: "/rehberlik/ogrenci-dashboard", destination: "/students", permanent: false },
      // Rehberlik kopyaları → ortak ekranlar
      { source: "/rehberlik/clubs", destination: "/clubs", permanent: false },
      { source: "/rehberlik/clubs/:path*", destination: "/clubs/:path*", permanent: false },
      { source: "/rehberlik/gezi", destination: "/gezi", permanent: false },
      { source: "/rehberlik/gezi/:path*", destination: "/gezi/:path*", permanent: false },
      { source: "/rehberlik/neredeyiz", destination: "/neredeyiz", permanent: false },
    ]
  },
  async rewrites() {
    return [
      // Eski mobil build'ler: /api/notifications/[id] "push-token"i yutmasın
      {
        source: "/api/notifications/push-token",
        destination: "/api/mobile/push-token",
      },
    ]
  },
};

export default nextConfig;
