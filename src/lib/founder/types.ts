/** Kurucu paneli özeti (/api/dashboard/kurucu) — sunucu ve istemcinin ortak tipleri */

export type YearSummary = {
  label: string
  /** Yeni kayıt + kayıt yenileyen */
  total: number
  newRegistrations: number
  renewed: number
  /** Kaydını yenileyenlerden kitap alan / almayan */
  books: { received: number; notReceived: number }
}

export type NextYearSummary = YearSummary & {
  /** Kaydını yenileyebilecek öğrenciler (12. sınıflar hariç) ve bunlardan yenileyenler */
  renewable: number
  renewedOfRenewable: number
  contracts: { count: number; lastWeek: number; tuition: number }
  appointments: { today: number; upcoming: number; waitingResult: number; came: number; missed: number }
}

export type GradeRow = {
  grade: number
  /** Bu yıl bu sınıfta okuyan */
  students: number
  renewed: number
  renewable: boolean
  /** Sonraki yıl bu sınıfa yeni kayıt olan */
  nextNew: number
}

export type FounderOverview = {
  active: YearSummary | null
  next: NextYearSummary | null
  grades: GradeRow[]
  pipeline: { scholarship: number; scholarshipWeek: number; offers: number; candidates: number }
  comms: {
    unreadNotices: number
    unreadMessages: number
    pendingRequests: number
    openReports: number
    last30: { sent: number; seen: number }
    recent: Array<{
      id: string
      type: string
      subject: string
      sender: string
      recipient: string | null
      createdAt: string
      total: number
      seen: number
    }>
  }
  school: {
    students: number
    classes: number
    staff: number
    onLeave: number
    pendingLeaves: number
    attendance: { date: string; taken: number; absent: number } | null
    hrNew: number
    hrMeeting: number
    clubs: number
    activities: number
    parentMeetings: number
    exams: number
  }
}
