"use client"
import { notify } from "@/lib/notify"
import { isoDateTR } from "@/lib/dates"

import { useState, useEffect, useCallback, useRef } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PaymentStatusPicker } from "@/components/registration/PaymentStatusPicker"
import { PAYMENT_PLANS } from "@/lib/payment-plans"
import { Banknote, Download, List, ExternalLink, Lock } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  contractYearLabelFromAcademicYear,
  getRenewalTargetYearFromList,
  getRenewalYearSetupIssue,
  renewalSetupErrorMessage,
  type AcademicYearListItem,
} from "@/lib/academic-year-ui"
import {
  applyFixedContractFees,
  formatFixedFeeDisplay,
  FIXED_CLOTHING_FEE,
  FIXED_COURSE_FEE,
  FIXED_STUDY_HALL_FEE,
} from "@/lib/contract-fixed-fees"
import {
  formatPersonName,
  formatTcInput,
  formatValidationAlert,
  validateContractFields,
  validateUniformFields,
} from "@/lib/registration-form-validation"
import { renewalTargetClassLabel } from "@/lib/student-grade-level"
import { StudentPicker } from "@/components/registration/StudentPicker"
import { BookStatusPicker } from "@/components/registration/BookStatusPicker"
import { FeeQuoteDialog } from "@/components/registration/FeeQuoteDialog"
import { ParentInfoForm } from "@/components/registration/ParentInfoForm"
import { PaymentMethodPicker } from "@/components/registration/PaymentMethodPicker"
import { feeForMethod, planAfterMethodChange, plansForMethod, type PaymentMethod } from "@/lib/payment-method"
import { formatFee, normalizeTuitionFee, type FeeQuote } from "@/lib/students/fee-quote"
import { missingParentInfo } from "@/lib/students/parent-info"
import { canEditTuitionFeesInBrowser } from "@/lib/students/tuition-access"

interface Student {
  id: string
  firstName: string
  lastName: string
  tcNumber: string
  grade: string
  address: string
  birthDate: string
  motherName: string
  motherTc: string
  motherPhone: string
  motherAddress: string
  motherOccupation: string
  fatherName: string
  fatherTc: string
  fatherPhone: string
  fatherAddress: string
  fatherOccupation: string
  bookPaymentPaid?: boolean | null
}

type FeeQuoteState = { status: "loading" | "ready" | "error"; fees: FeeQuote | null }

export default function RenewalPage() {
  const router = useRouter()
  const [students, setStudents] = useState<Student[]>([])
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [studentsLoading, setStudentsLoading] = useState(true)
  // Öğrenci seçilince veliye gösterilen ücret ekranı
  const [feeDialogOpen, setFeeDialogOpen] = useState(false)
  const [feeQuote, setFeeQuote] = useState<FeeQuoteState>({ status: "loading", fees: null })
  /** Sözleşmedeki tutarları yalnızca kurucu ve sistem yöneticisi değiştirir (sunucu da doğrular) */
  const [canEditFees, setCanEditFees] = useState(false)
  useEffect(() => {
    setCanEditFees(canEditTuitionFeesInBrowser())
  }, [])
  /** Son istek: başka öğrenciye geçilirse eski yanıt yok sayılır */
  const detailsRequest = useRef(0)
  const [hasExistingRenewal, setHasExistingRenewal] = useState(false)
  const [existingRenewalInfo, setExistingRenewalInfo] = useState<string>("")
  const [renewalTarget, setRenewalTarget] = useState<{
    id: string
    name: string
    label: string
  } | null>(null)
  const [renewalSetupMessage, setRenewalSetupMessage] = useState<string | null>(null)
  const [renewalYearLoading, setRenewalYearLoading] = useState(true)
  
  // Ana Sözleşme Form Verileri
  const [mainContractData, setMainContractData] = useState({
    // Öğrenci ve Sözleşme Bilgileri
    studentName: "",
    studentClass: "",
    studentTC: "",
    studentBirthDate: "",
    schoolLicenseNo: "",
    contractNo: "",
    registrationResponsible: "",
    registrationDate: isoDateTR(),
    
    // Sözleşme Metni
    contractStudentName: "",
    contractParentName: "",
    
    // Ödeme Bilgileri - Kurumun İlan Ettiği Ücretler
    announcedTuitionFee: "",
    announcedClothingFee: FIXED_CLOTHING_FEE,
    announcedCourseFee: FIXED_COURSE_FEE,
    announcedStudyHallFee: FIXED_STUDY_HALL_FEE,
    announcedTotal: "",
    
    // Ödeme Bilgileri - Öğrenci İçin Belirlenen Ücretler
    studentTuitionFee: "",
    studentClothingFee: FIXED_CLOTHING_FEE,
    studentCourseFee: FIXED_COURSE_FEE,
    studentStudyHallFee: FIXED_STUDY_HALL_FEE,
    studentTotal: "",
    
    // Ödeme Planı ve Muacceliyet
    academicYear: "",
    paymentPlan: "",
    paymentDueDate: "",
    
    // İmza ve Tarih
    parentSignature: "",
    contractDate: "",
    registrarName: "",
    registrarSignature: "",
    
    // Servis Bilgileri
  })

  /** Velinin seçtiği ödeme şekli: öğrenci ücreti bu şeklin tutarıdır */
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null)

  /** Kitap Alındı / Alınmadı; seçilmeden sözleşme kaydedilmez */
  const [bookReceived, setBookReceived] = useState<boolean | null>(null)

  // Diğer Sözleşme Form Verileri
  const [otherContractData, setOtherContractData] = useState({
    // Kitap ve Forma Sözleşmesi
    uniformSize: "",
    uniformPrice: "",
    uniformDeliveryDate: "",
    uniformItems: [] as string[],
    paymentReceived: false,
    paymentNotReceived: false,
  })

  // Sınıf bazlı kitap ve forma ücret tablosu (TL)
  const bookAndUniformPrices: Record<string, Record<string, number>> = {
    "5. Sınıf": {
      "Şubat": 51348,
      "Mart": 52883,
      "Nisan": 54464,
      "Mayıs": 56093,
      "Haziran": 57770,
      "Temmuz": 59497,
      "Ağustos": 61276,
      "Eylül": 63108,
    },
    "6. Sınıf": {
      "Şubat": 48396,
      "Mart": 49843,
      "Nisan": 51333,
      "Mayıs": 52868,
      "Haziran": 54448,
      "Temmuz": 56076,
      "Ağustos": 57753,
      "Eylül": 59480,
    },
    "7. Sınıf": {
      "Şubat": 48396,
      "Mart": 49843,
      "Nisan": 51333,
      "Mayıs": 52868,
      "Haziran": 54448,
      "Temmuz": 56076,
      "Ağustos": 57753,
      "Eylül": 59480,
    },
    "8. Sınıf": {
      "Şubat": 48396,
      "Mart": 49843,
      "Nisan": 51333,
      "Mayıs": 52868,
      "Haziran": 54448,
      "Temmuz": 56076,
      "Ağustos": 57753,
      "Eylül": 59480,
    },
    "9. Sınıf": {
      "Şubat": 48444,
      "Mart": 49892,
      "Nisan": 51384,
      "Mayıs": 52920,
      "Haziran": 54502,
      "Temmuz": 56132,
      "Ağustos": 57810,
      "Eylül": 59539,
    },
    "10. Sınıf": {
      "Şubat": 45492,
      "Mart": 46852,
      "Nisan": 48253,
      "Mayıs": 49695,
      "Haziran": 51181,
      "Temmuz": 52712,
      "Ağustos": 54288,
      "Eylül": 55911,
    },
    "11. Sınıf": {
      "Şubat": 45492,
      "Mart": 46852,
      "Nisan": 48253,
      "Mayıs": 49695,
      "Haziran": 51181,
      "Temmuz": 52712,
      "Ağustos": 54288,
      "Eylül": 55911,
    },
    "12. Sınıf": {
      "Şubat": 48660,
      "Mart": 50114,
      "Nisan": 51613,
      "Mayıs": 53156,
      "Haziran": 54745,
      "Temmuz": 56382,
      "Ağustos": 58068,
      "Eylül": 59805,
    },
  }

  // Öğrencinin sınıfına göre fiyat tablosunu al
  const getPriceTableForGrade = () => {
    let grade = mainContractData.studentClass
    if (!grade && selectedStudent) {
      // Sınıf formatını "X. Sınıf" formatına çevir
      const studentGrade = selectedStudent.grade || ""
      if (studentGrade.includes("Sınıf")) {
        grade = studentGrade
      } else {
        const gradeNum = parseInt(studentGrade.replace(/\D/g, ''))
        if (!isNaN(gradeNum) && gradeNum >= 5 && gradeNum <= 12) {
          grade = `${gradeNum}. Sınıf`
        }
      }
    }
    if (!grade) return null
    return bookAndUniformPrices[grade] || null
  }

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return ""
    try {
      // Eğer DD.MM.YYYY formatındaysa ISO formatına çevir
      if (typeof date === "string" && date.includes('.') && date.length === 10) {
        const parts = date.split('.')
        if (parts.length === 3) {
          const [day, month, year] = parts
          return `${year}-${month}-${day}`
        }
      }
      const parsed = new Date(date)
      if (!isNaN(parsed.getTime())) {
        return isoDateTR(parsed)
      }
      const stringDate = typeof date === "string" ? date : ""
      return stringDate.includes("T") ? stringDate.split("T")[0] : stringDate
    } catch {
      const stringDate = typeof date === "string" ? date : ""
      return stringDate.includes("T") ? stringDate.split("T")[0] : stringDate
    }
  }

  // ISO formatından DD.MM.YYYY formatına çevir (görüntüleme için)
  const formatDateForDisplay = (date: string | Date | null | undefined) => {
    if (!date) return ""
    try {
      // Eğer zaten DD.MM.YYYY formatındaysa olduğu gibi döndür
      if (typeof date === "string" && date.includes('.') && date.length === 10) {
        return date
      }
      // ISO formatından (YYYY-MM-DD) DD.MM.YYYY'ye çevir
      if (typeof date === "string" && date.includes('-') && date.length === 10) {
        const parts = date.split('-')
        if (parts.length === 3) {
          return `${parts[2]}.${parts[1]}.${parts[0]}`
        }
      }
      const parsed = new Date(date)
      if (!isNaN(parsed.getTime())) {
        const day = String(parsed.getDate()).padStart(2, '0')
        const month = String(parsed.getMonth() + 1).padStart(2, '0')
        const year = parsed.getFullYear()
        return `${day}.${month}.${year}`
      }
      return String(date)
    } catch {
      return String(date || "")
    }
  }

  const fetchStudents = useCallback(async () => {
    try {
      // Kayıt yenileme ekranında listelenen öğrenciler (API varsayılanı: 5–12. sınıf)
      // pagination'ı yüksek bir limit ile kullanıyoruz.
      const response = await fetch("/api/students?limit=1000")
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }
      const data = await response.json()

      if (Array.isArray(data)) {
        setStudents(data as Student[])
      } else if (data.students) {
        setStudents(data.students as Student[])
      } else {
        setStudents([])
      }
    } catch (error) {
      console.error("Error fetching students:", error)
      setStudents([])
    } finally {
      setStudentsLoading(false)
    }
  }, [])


  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setRenewalYearLoading(true)
      try {
        const res = await fetch("/api/neredeyiz/academic-years?forContracts=1")
        if (!res.ok) throw new Error("academic-years")
        const data = (await res.json()) as AcademicYearListItem[]
        if (cancelled) return
        const rows = Array.isArray(data) ? data : []
        const t = getRenewalTargetYearFromList(rows)
        setRenewalTarget(t)
        if (t) {
          setRenewalSetupMessage(null)
        } else {
          const issue = getRenewalYearSetupIssue(rows)
          setRenewalSetupMessage(
            issue ? renewalSetupErrorMessage(issue, rows) : "Akademik yıl ayarları kayıt yenileme için uygun değil."
          )
        }
      } catch {
        if (!cancelled) {
          setRenewalTarget(null)
          setRenewalSetupMessage("Akademik yıllar yüklenemedi. Sayfayı yenileyin veya Ayarlar → Akademik Yıllar bölümünü kontrol edin.")
        }
      } finally {
        if (!cancelled) setRenewalYearLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!renewalTarget) return
    setMainContractData((prev) => ({ ...prev, academicYear: renewalTarget.label }))
  }, [renewalTarget])

  // Registration date ve payment due date'i otomatik ayarla
  useEffect(() => {
    if (mainContractData.registrationDate && !mainContractData.paymentDueDate) {
      const regDate = new Date(mainContractData.registrationDate)
      const dueDate = new Date(regDate)
      dueDate.setDate(dueDate.getDate() + 15)
      setMainContractData(prev => ({
        ...prev,
        paymentDueDate: isoDateTR(dueDate)
      }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainContractData.registrationDate])

  useEffect(() => {
    fetchStudents()
  }, [fetchStudents])

  // Sözleşme numarasını otomatik oluştur
  const generateContractNumber = async (date: string) => {
    if (!date) return ""
    
    // Tarihi DDMMYYYY formatına çevir
    const dateObj = new Date(date)
    const day = String(dateObj.getDate()).padStart(2, '0')
    const month = String(dateObj.getMonth() + 1).padStart(2, '0')
    const year = dateObj.getFullYear()
    const datePrefix = `${day}${month}${year}`
    
    try {
      // O tarihte kaç sözleşme (new-registration + renewal) yapıldığını say
      const startOfDay = new Date(date)
      startOfDay.setHours(0, 0, 0, 0)
      const endOfDay = new Date(date)
      endOfDay.setHours(23, 59, 59, 999)
      
      const [newRegRes, renewalRes] = await Promise.all([
        fetch(`/api/new-registrations/stats?startDate=${startOfDay.toISOString()}&endDate=${endOfDay.toISOString()}`),
        fetch(`/api/renewals/stats?startDate=${startOfDay.toISOString()}&endDate=${endOfDay.toISOString()}`)
      ])
      
      const newRegData = newRegRes.ok ? await newRegRes.json() : { total: 0 }
      const renewalData = renewalRes.ok ? await renewalRes.json() : { total: 0 }
      
      const totalContracts = (newRegData.total || 0) + (renewalData.total || 0)
      const sequenceNumber = totalContracts + 1
      
      return `${datePrefix}-${sequenceNumber}`
    } catch (error) {
      console.error("Error generating contract number:", error)
      // Hata durumunda sadece tarih + 1 döndür
      return `${datePrefix}-1`
    }
  }

  // Kullanıcı adını, tarihi ve sözleşme numarasını otomatik doldur (sadece bir kez)
  useEffect(() => {
    const staffName = localStorage.getItem("staff_name")
    const today = isoDateTR()
    
    const updateData = async () => {
      if (staffName) {
        const formattedStaffName = formatPersonName(staffName)
        setMainContractData(prev => ({
          ...prev,
          registrationResponsible: prev.registrationResponsible || formattedStaffName,
          registrarName: prev.registrarName || formattedStaffName,
          contractDate: prev.contractDate || today,
          registrationDate: prev.registrationDate || today
        }))
      } else {
        setMainContractData(prev => ({
          ...prev,
          contractDate: prev.contractDate || today,
          registrationDate: prev.registrationDate || today
        }))
      }
      
      // Sözleşme numarasını oluştur
      const contractNo = await generateContractNumber(today)
      if (contractNo) {
        setMainContractData(prev => ({
          ...prev,
          contractNo
        }))
      }
    }
    
    updateData()
  }, [])

  const handleDownloadCombinedPDF = async () => {
    if (!selectedStudent) {
      notify("⚠️ Lütfen önce bir öğrenci seçin!")
      return
    }

    if (!renewalTarget) {
      notify(
        `⚠️ ${renewalSetupMessage ?? "Kayıt yenileme için akademik yıl ayarları eksik veya uyumsuz."}\n\nAna menüden Ayarlar → Akademik Yıllar sekmesine gidin.`
      )
      return
    }

    // Mevcut kayıt yenileme kontrolü
    if (hasExistingRenewal) {
      notify(`⚠️ ${existingRenewalInfo}\n\nBu öğrenci için seçilen akademik yılda zaten kayıt yenileme yapılmış. Tekrar kayıt yenileme yapılamaz!`)
      return
    }

    const renewalClass = renewalTargetClassLabel(selectedStudent.grade)
    if (!renewalClass) {
      notify(
        "⚠️ Öğrencinin sınıfı kayıt yenileme için uygun değil (5–12. sınıf olmalıdır)."
      )
      return
    }

    const contractPayload = applyFixedContractFees({
      ...mainContractData,
      // "425.000" yazılırsa 425 olarak okunmasın
      announcedTuitionFee: normalizeTuitionFee(mainContractData.announcedTuitionFee) ?? "",
      studentTuitionFee: normalizeTuitionFee(mainContractData.studentTuitionFee) ?? "",
      academicYear: renewalTarget.label,
      studentClass: renewalClass,
      ...(paymentMethod && { paymentMethod }),
      // Havalede taksit planı zorunlu değildir
      paymentPlan: mainContractData.paymentPlan || (paymentMethod === "Havale" ? "Havale" : ""),
    })
    const contractErrors = validateContractFields(contractPayload)
    const uniformErrors = validateUniformFields(otherContractData)
    const allErrors = [...contractErrors, ...uniformErrors]
    if (!paymentMethod) allErrors.unshift("Ödeme şekli seçilmelidir (Havale veya Kredi Kartı).")
    if (bookReceived === null) allErrors.push("Kitap durumu seçilmelidir (Kitap Alındı veya Kitap Alınmadı).")
    if (allErrors.length > 0) {
      notify(formatValidationAlert(allErrors))
      return
    }

    try {
      // Hedef sınıf (studentClass) sözleşmede kaydedilir; öğrencinin aktif sınıf düzeyi değişmez.
      const contracts = [
        {
          type: "renewal",
          data: {
            studentId: selectedStudent.id,
            contractData: {
              ...contractPayload,
              academicYear: renewalTarget.label,
              academicYearId: renewalTarget.id,
              studentName: `${selectedStudent.firstName} ${selectedStudent.lastName}`,
              studentTC: selectedStudent.tcNumber,
              studentClass: renewalClass,
              studentBirthDate: formatDate(selectedStudent.birthDate),
              contractStudentName: `${selectedStudent.firstName} ${selectedStudent.lastName}`,
              contractParentName: "",
              bookReceived,
            },
          }
        },
        {
          type: "uniform",
          data: {
            studentId: selectedStudent.id,
            contractData: {
              studentName: `${selectedStudent.firstName} ${selectedStudent.lastName}`,
              tcNumber: selectedStudent.tcNumber,
              uniformSize: otherContractData.uniformSize,
              uniformPrice: otherContractData.uniformPrice,
              deliveryDate: otherContractData.uniformDeliveryDate,
              uniformItems: otherContractData.uniformItems,
              paymentReceived: otherContractData.paymentReceived,
              paymentNotReceived: otherContractData.paymentNotReceived,
              studentClass: renewalClass,
            }
          }
        },
      ]

      // Tüm sözleşmeleri kaydet
      const responses = await Promise.all(
        contracts.map(contract => {
          const endpoint = contract.type === "renewal" 
            ? "/api/renewals" 
            : `/api/${contract.type}-contracts`
          
          const requestBody = contract.type === "renewal" 
            ? contract.data
            : contract.data
          
          return fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody)
          })
        })
      )

      const allSuccessful = responses.every(response => response.ok)

      if (!allSuccessful) {
        const errorResponses = responses.filter(r => !r.ok)
        const errorMessages = await Promise.all(
          errorResponses.map(async (r) => {
            const errorData = await r.json().catch(() => ({}))
            return errorData.error || "Bilinmeyen hata"
          })
        )
        notify(`⚠️ Sözleşmeler kaydedilirken hata oluştu!\n\n${errorMessages.join("\n")}`)
        return
      }

      // Ana sözleşme (renewal) ID'sini al
      const mainContractResponse = await responses[0].json()
      const contractId = mainContractResponse.id || mainContractResponse.renewal?.id

      if (!contractId) {
        notify("⚠️ Sözleşme ID'si alınamadı!")
        return
      }

      // PDF'i indir
      const response = await fetch(`/api/pdf/combined/${contractId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contractTypes: [
            "renewal",
            "uniform",
          ],
          mainContractData: { ...contractPayload, studentClass: renewalClass },
          otherContractData: otherContractData
        })
      })

      if (response.ok) {
        const blob = await response.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `tum-sozlesmeler-${selectedStudent.firstName}-${selectedStudent.lastName}.pdf`
        document.body.appendChild(a)
        a.click()
        window.URL.revokeObjectURL(url)
        document.body.removeChild(a)
        
        notify(`✅ Kayıt yenileme başarıyla tamamlandı!\n\n` +
          `Öğrenci: ${selectedStudent.firstName} ${selectedStudent.lastName}\n` +
          `TC: ${selectedStudent.tcNumber}\n\n` +
          `✓ Sözleşmeler kaydedildi\n` +
          `✓ PDF dosyası indirildi.`)
      } else {
        const errorData = await response.json().catch(() => ({}))
        notify(`⚠️ PDF oluşturulurken hata oluştu!\n\n${errorData.error || errorData.details || "Bilinmeyen hata"}`)
      }
    } catch (error) {
      console.error("Error downloading PDF:", error)
      notify("PDF indirilirken hata oluştu!")
    }
  }

  /** Güncel öğrenci kaydı: veliye gösterilen ücretler ile sözleşmenin öğrenim ücreti alanları */
  const loadStudentDetails = async (studentId: string) => {
    const request = ++detailsRequest.current
    setFeeQuote({ status: "loading", fees: null })
    try {
      const response = await fetch(`/api/students/${studentId}?format=legacy`)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const details: Student & FeeQuote = await response.json()
      if (request !== detailsRequest.current) return
      setFeeQuote({
        status: "ready",
        fees: { feeMeb: details.feeMeb, feeTransfer: details.feeTransfer, feeCreditCard: details.feeCreditCard },
      })
      // Eksik veli bilgisi kontrolü ve sözleşme güncel kayda göre yapılsın
      setSelectedStudent(prev => (prev?.id === details.id ? { ...prev, ...details } : prev))
      const refreshedClass = renewalTargetClassLabel(details.grade)
      setMainContractData(prev => ({
        ...prev,
        announcedTuitionFee: details.feeMeb || prev.announcedTuitionFee,
        ...(refreshedClass ? { studentClass: refreshedClass } : {}),
      }))
    } catch (err) {
      console.error("Error fetching student details:", err)
      if (request === detailsRequest.current) setFeeQuote({ status: "error", fees: null })
    }
  }

  const choosePaymentMethod = (method: PaymentMethod) => {
    setPaymentMethod(method)
    setMainContractData(prev => ({
      ...prev,
      studentTuitionFee: feeForMethod(feeQuote.fees, method) ?? "",
      paymentPlan: planAfterMethodChange(prev.paymentPlan, method),
    }))
    // Ödeme şekli seçildiyse ödeme o şekilde alınmıştır; alınmadıysa aşağıdan değiştirilir
    setOtherContractData(prev => ({ ...prev, paymentReceived: true, paymentNotReceived: false }))
  }

  const proceedToContract = () => {
    setFeeDialogOpen(false)
    // Pencere kapanıp sayfa yeniden kaydırılabilir olunca forma in
    scrollToForm()
  }

  /** Eksik veli bilgisi varsa o forma, yoksa sözleşmeye iner */
  const scrollToForm = () => {
    setTimeout(
      () =>
        (document.getElementById("veli-bilgileri") ?? document.getElementById("sozlesme-formu"))?.scrollIntoView({
          block: "start",
          behavior: "smooth",
        }),
      50
    )
  }

  const handleStudentSelect = async (student: Student) => {
    setSelectedStudent(student)
    setFeeDialogOpen(true)
    setHasExistingRenewal(false)
    setExistingRenewalInfo("")
    // Bu dönem için önceden "Aldı" işaretlendiyse seçili gelir
    setBookReceived(student.bookPaymentPaid === true ? true : null)
    
    const formattedBirthDate = formatDate(student.birthDate)
    const nextClass = renewalTargetClassLabel(student.grade) ?? ""
    const fullName = formatPersonName(`${student.firstName} ${student.lastName}`)
    setMainContractData(prev => ({
      ...prev,
      studentName: fullName,
      studentTC: formatTcInput(student.tcNumber || ""),
      studentClass: nextClass,
      studentBirthDate: formattedBirthDate, // ISO formatında sakla (YYYY-MM-DD)
      contractStudentName: fullName,
      contractParentName: "",
      // Önceki öğrencinin ücreti yeni öğrencinin sözleşmesinde kalmasın
      announcedTuitionFee: "",
      studentTuitionFee: "",
      paymentPlan: ""
    }))
    setPaymentMethod(null)
    setOtherContractData(prev => ({ ...prev, paymentReceived: false, paymentNotReceived: false }))
    
    await loadStudentDetails(student.id)
  }

  // Randevular sekmesinden "Yenilemeye Geç" ile gelindiğinde (?studentId=…) öğrenci seçili açılır
  const preselected = useRef(false)
  useEffect(() => {
    if (preselected.current || students.length === 0) return
    preselected.current = true
    const studentId = new URLSearchParams(window.location.search).get("studentId")
    if (!studentId) return
    const student = students.find((s) => s.id === studentId)
    if (student) {
      void handleStudentSelect(student)
      document.getElementById("ogrenci-secimi")?.scrollIntoView({ block: "start" })
    } else {
      notify("Öğrenci listede bulunamadı, arayarak seçin", "warning")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students])

  // Akademik yıl değiştiğinde veya öğrenci seçildiğinde mevcut kayıt yenilemeyi kontrol et
  useEffect(() => {
    const checkExistingRenewal = async () => {
      if (!selectedStudent || !mainContractData.academicYear) {
        setHasExistingRenewal(false)
        setExistingRenewalInfo("")
        return
      }

      try {
        const response = await fetch(`/api/renewals?studentId=${selectedStudent.id}&academicYear=${encodeURIComponent(mainContractData.academicYear)}`)
        if (response.ok) {
          const renewals = await response.json()
          if (Array.isArray(renewals) && renewals.length > 0) {
            setHasExistingRenewal(true)
            const renewal = renewals[0]
            const createdAt = new Date(renewal.createdAt).toLocaleDateString('tr-TR', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            })
            setExistingRenewalInfo(`Bu öğrenci için ${mainContractData.academicYear} akademik yılında zaten kayıt yenileme yapılmış. (Tarih: ${createdAt})`)
          } else {
            setHasExistingRenewal(false)
            setExistingRenewalInfo("")
          }
        }
      } catch (err) {
        console.error("Error checking existing renewal:", err)
        setHasExistingRenewal(false)
        setExistingRenewalInfo("")
      }
    }

    checkExistingRenewal()
  }, [selectedStudent, mainContractData.academicYear])

  const needsParentInfo =
    !!selectedStudent && !hasExistingRenewal && missingParentInfo(selectedStudent).length > 0
  const feesMissing =
    feeQuote.status === "ready" &&
    (!feeQuote.fees?.feeMeb || (!feeQuote.fees.feeTransfer && !feeQuote.fees.feeCreditCard))

  return (
    <div className="p-6">
      <div className="mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Kayıt Yenileme Sözleşmesi</h1>
            <p className="text-gray-600 mt-2 text-sm sm:text-base">Öğrenci kayıt yenileme sözleşmesini oluşturun</p>
          </div>
          <Button
            onClick={() => router.push('/renewal/list')}
            className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white"
          >
            <List className="h-4 w-4 mr-2" />
            Kayıtları Görüntüle
          </Button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
        {/* Öğrenci Seçimi */}
        <Card id="ogrenci-secimi">
          <CardHeader>
            <CardTitle>Öğrenci Seçimi</CardTitle>
            <CardDescription>Kayıt yenileme yapılacak öğrenciyi seçin</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-6">
              <Label htmlFor="studentSearch">Öğrenci Ara *</Label>
              <div className="mt-2">
                <StudentPicker id="studentSearch" students={students} loading={studentsLoading} onSelect={handleStudentSelect} />
              </div>
            </div>

            {selectedStudent && (
              <div className={`p-4 rounded ${hasExistingRenewal ? 'bg-red-50 border-2 border-red-300' : 'bg-gray-50'}`}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium">Seçilen Öğrenci Bilgileri</h3>
                  <Button type="button" variant="outline" size="sm" onClick={() => setFeeDialogOpen(true)}>
                    <Banknote className="h-4 w-4 mr-2" />
                    Ücretleri Göster
                  </Button>
                </div>
                {hasExistingRenewal && (
                  <div className="mb-3 p-3 bg-red-100 border border-red-300 rounded text-red-800">
                    <p className="font-semibold">⚠️ Uyarı!</p>
                    <p className="text-sm">{existingRenewalInfo}</p>
                    <p className="text-sm mt-1">Bu öğrenci için seçilen akademik yılda kayıt yenileme yapılamaz.</p>
                  </div>
                )}
                <p><strong>Ad Soyad:</strong> {selectedStudent.firstName} {selectedStudent.lastName}</p>
                <p><strong>TC Kimlik No:</strong> {selectedStudent.tcNumber}</p>
                <p><strong>Mevcut sınıf (bu yıl):</strong> {selectedStudent.grade}</p>
                {mainContractData.studentClass && (
                  <p><strong>Hedef sınıf (yenileme):</strong> {mainContractData.studentClass}</p>
                )}
                <p><strong>Adres:</strong> {selectedStudent.address}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                  <div>
                    <h4 className="font-medium">Öğrenci Anne Bilgileri</h4>
                    <p className="text-sm text-gray-600">{selectedStudent.motherName} • TC: {selectedStudent.motherTc}</p>
                    <p className="text-sm text-gray-600">Tel: {selectedStudent.motherPhone}</p>
                    <p className="text-sm text-gray-600">Adres: {selectedStudent.motherAddress}</p>
                    <p className="text-sm text-gray-600">Meslek: {selectedStudent.motherOccupation}</p>
                  </div>
                  <div>
                    <h4 className="font-medium">Öğrenci Baba Bilgileri</h4>
                    <p className="text-sm text-gray-600">{selectedStudent.fatherName} • TC: {selectedStudent.fatherTc}</p>
                    <p className="text-sm text-gray-600">Tel: {selectedStudent.fatherPhone}</p>
                    <p className="text-sm text-gray-600">Adres: {selectedStudent.fatherAddress}</p>
                    <p className="text-sm text-gray-600">Meslek: {selectedStudent.fatherOccupation}</p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {selectedStudent && needsParentInfo && (
          <ParentInfoForm
            key={selectedStudent.id}
            student={selectedStudent}
            onSaved={(values) => {
              setSelectedStudent(prev => (prev ? { ...prev, ...values } : prev))
              setStudents(prev => prev.map(s => (s.id === selectedStudent.id ? { ...s, ...values } : s)))
              scrollToForm()
            }}
          />
        )}

        {selectedStudent && !needsParentInfo && (
          <>
            {/* Ana Sözleşme Formu */}
            <Card id="sozlesme-formu" className={`scroll-mt-4 ${hasExistingRenewal ? 'opacity-60 pointer-events-none' : ''}`}>
              <CardHeader>
                <CardTitle className="text-blue-600">EĞİTİM ÖĞRETİM HİZMET SÖZLEŞMESİ</CardTitle>
                <CardDescription>Ana sözleşme formu - Öğrenci ve ödeme bilgileri</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-6">
                  {/* Öğrenci ve Sözleşme Bilgileri */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="studentName">Öğrenci Adı *</Label>
                      <Input
                        id="studentName"
                        value={mainContractData.studentName}
                        onChange={(e) => setMainContractData({ ...mainContractData, studentName: formatPersonName(e.target.value) })}
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <Label htmlFor="studentClass">Kayıt yenileme hedef sınıfı *</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Mevcut kayıtlı sınıf:{" "}
                        <span className="font-medium text-foreground">
                          {selectedStudent.grade?.trim() || "—"}
                        </span>
                        . Hedef, bir üst düzeydir (12. sınıfta hedef yine 12. sınıftır); kullanıcı
                        değiştiremez.
                      </p>
                      <Input
                        id="studentClass"
                        readOnly
                        tabIndex={-1}
                        value={mainContractData.studentClass || "—"}
                        className="mt-1.5 bg-muted/60 cursor-default"
                      />
                    </div>
                    <div>
                      <Label htmlFor="studentTC">TC *</Label>
                      <Input
                        id="studentTC"
                        value={mainContractData.studentTC}
                        onChange={(e) => setMainContractData({ ...mainContractData, studentTC: formatTcInput(e.target.value) })}
                        maxLength={11}
                        inputMode="numeric"
                        placeholder="11 haneli TC"
                      />
                    </div>
                    <div>
                      <Label htmlFor="studentBirthDate">Doğum Tarihi * (GG.AA.YYYY)</Label>
                      <Input
                        id="studentBirthDate"
                        type="text"
                        value={formatDateForDisplay(mainContractData.studentBirthDate)}
                        onChange={(e) => {
                          let value = e.target.value.replace(/\D/g, '') // Sadece rakamları al
                          // Maksimum 8 rakam (DDMMYYYY)
                          if (value.length > 8) value = value.slice(0, 8)
                          
                          // Formatla: DD.MM.YYYY
                          let formatted = value
                          if (value.length > 2) {
                            formatted = value.slice(0, 2) + '.' + value.slice(2)
                          }
                          if (value.length > 4) {
                            formatted = value.slice(0, 2) + '.' + value.slice(2, 4) + '.' + value.slice(4)
                          }
                          
                          // ISO formatına çevir (YYYY-MM-DD) - backend için
                          let isoDate = formatted
                          if (value.length === 8) {
                            const day = value.slice(0, 2)
                            const month = value.slice(2, 4)
                            const year = value.slice(4, 8)
                            isoDate = `${year}-${month}-${day}`
                          }
                          
                          setMainContractData({ ...mainContractData, studentBirthDate: isoDate })
                        }}
                        placeholder="GG.AA.YYYY (örn: 12.07.2016)"
                        maxLength={10}
                      />
                    </div>
                    <div>
                      <Label>Okul Ruhsat No *</Label>
                      <div className="flex gap-2 mt-1">
                        <Button
                          type="button"
                          variant={mainContractData.schoolLicenseNo === "574450" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setMainContractData({ ...mainContractData, schoolLicenseNo: "574450" })}
                        >
                          Anadolu Lisesi
                        </Button>
                        <Button
                          type="button"
                          variant={mainContractData.schoolLicenseNo === "574451" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setMainContractData({ ...mainContractData, schoolLicenseNo: "574451" })}
                        >
                          Fen Lisesi
                        </Button>
                        <Button
                          type="button"
                          variant={mainContractData.schoolLicenseNo === "574449" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setMainContractData({ ...mainContractData, schoolLicenseNo: "574449" })}
                        >
                          Ortaokul
                        </Button>
                      </div>
                      {mainContractData.schoolLicenseNo && (
                        <div className="mt-2 text-sm text-gray-600">
                          Seçilen Ruhsat No: <span className="font-semibold">{mainContractData.schoolLicenseNo}</span>
                        </div>
                      )}
                    </div>
                    <div>
                      <Label htmlFor="contractNo">Sözleşme No *</Label>
                      <Input
                        id="contractNo"
                        value={mainContractData.contractNo}
                        readOnly
                        className="bg-gray-100 cursor-not-allowed"
                      />
                    </div>
                    <div>
                      <Label htmlFor="registrationResponsible">Kayıt/Kayıt Yenileme Sorumlusu *</Label>
                      <Input
                        id="registrationResponsible"
                        value={mainContractData.registrationResponsible}
                        onChange={(e) => setMainContractData(prev => ({ ...prev, registrationResponsible: formatPersonName(e.target.value) }))}
                        placeholder="Kayıt sorumlusunun adı soyadı"
                      />
                    </div>
                    <div>
                      <Label htmlFor="registrationDate">Kayıt/Kayıt Yenileme Tarihi *</Label>
                      <Input
                        id="registrationDate"
                        type="date"
                        value={mainContractData.registrationDate}
                        onChange={(e) => setMainContractData({ ...mainContractData, registrationDate: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Ödeme Bilgileri */}
                  <div className="space-y-4">
                    <div className="flex justify-between items-center gap-4 flex-wrap">
                      <div className="flex flex-col gap-2 flex-1 min-w-[240px]">
                        <h3 className="text-lg font-semibold">ÖDEME BİLGİLERİ — Öğretim yılı</h3>
                        <p className="text-xs text-gray-600">
                          Kayıt yenileme <strong>yalnızca Ayarlar’da açık olan kayıt yenileme dönemi</strong> ile
                          yapılır; aktif öğretim yılından otomatik kaymaz. Sözleşme etiketi ve kimliği açık
                          döneme aittir.
                        </p>
                        {renewalYearLoading ? (
                          <p className="text-sm text-gray-500">Kayıt yenileme dönemi yükleniyor…</p>
                        ) : renewalTarget ? (
                          <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-sm">
                            <p className="font-semibold text-indigo-900">Açık kayıt yenileme dönemi</p>
                            <p className="text-indigo-800 mt-1">
                              {renewalTarget.name}{" "}
                              <span className="text-indigo-600">({renewalTarget.label})</span>
                            </p>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950 space-y-3">
                            <p className="leading-relaxed">
                              {renewalSetupMessage ??
                                "Kayıt yenileme dönemi açık değil. Ayarlar’dan «Kayıt Yenileme Dönemi» switch’ini açın."}
                            </p>
                            <Link
                              href="/yonetim/ayarlar"
                              className="inline-flex h-9 items-center justify-center rounded-md border border-amber-300 bg-background px-3 text-sm font-medium shadow-sm hover:bg-amber-100/60"
                            >
                              Ayarlar — Kayıt Yenileme Dönemi
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {!canEditFees && (
                      feesMissing ? (
                        <div className="flex flex-col gap-3 rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between">
                          <p>
                            <strong>Bu öğrencinin ücretleri girilmemiş, sözleşme yapılamaz.</strong> Kurucu veya sistem
                            yöneticisi öğrenci profilinden MEB, havale ve kredi kartı ücretlerini yazmalı.
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0"
                            disabled={feeQuote.status === "loading"}
                            onClick={() => void loadStudentDetails(selectedStudent.id)}
                          >
                            Ücreti yeniden kontrol et
                          </Button>
                        </div>
                      ) : (
                        <p className="flex items-center gap-2 text-sm text-gray-600">
                          <Lock className="h-4 w-4 shrink-0" />
                          Tutarları yalnızca kurucu ve sistem yöneticisi değiştirebilir.
                        </p>
                      )
                    )}

                    <PaymentMethodPicker
                      value={paymentMethod}
                      fees={feeQuote.fees}
                      canEditFees={canEditFees}
                      onChange={choosePaymentMethod}
                    />

                    <div className="grid grid-cols-3 gap-4">
                      <div className="font-semibold">Ücret Türü</div>
                      <div className="font-semibold text-center">Meb&apos;in Belirlediği Ücret (KDV Dahil)</div>
                      <div className="font-semibold text-center">Öğrenci Ücreti (KDV Dahil)</div>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div>Öğrenim Ücreti *</div>
                      <Input
                        value={canEditFees ? mainContractData.announcedTuitionFee : formatFee(mainContractData.announcedTuitionFee)}
                        onChange={(e) => setMainContractData({ ...mainContractData, announcedTuitionFee: e.target.value })}
                        placeholder="0"
                        readOnly={!canEditFees}
                        className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                      />
                      <Input
                        value={canEditFees ? mainContractData.studentTuitionFee : formatFee(mainContractData.studentTuitionFee)}
                        onChange={(e) => setMainContractData({ ...mainContractData, studentTuitionFee: e.target.value })}
                        placeholder="0"
                        readOnly={!canEditFees}
                        className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div>KIYAFET ÜCRETİ *</div>
                      <Input
                        value={formatFixedFeeDisplay(FIXED_CLOTHING_FEE)}
                        readOnly
                        className="bg-gray-100 cursor-not-allowed"
                      />
                      <Input
                        value={formatFixedFeeDisplay(FIXED_CLOTHING_FEE)}
                        readOnly
                        className="bg-gray-100 cursor-not-allowed"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div className="pl-4">Takviye Kursu Ücreti *</div>
                      <Input
                        value={formatFixedFeeDisplay(FIXED_COURSE_FEE)}
                        readOnly
                        className="bg-gray-100 cursor-not-allowed"
                      />
                      <Input
                        value={formatFixedFeeDisplay(FIXED_COURSE_FEE)}
                        readOnly
                        className="bg-gray-100 cursor-not-allowed"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div className="pl-4">Etüt Ücreti *</div>
                      <Input
                        value={formatFixedFeeDisplay(FIXED_STUDY_HALL_FEE)}
                        readOnly
                        className="bg-gray-100 cursor-not-allowed"
                      />
                      <Input
                        value={formatFixedFeeDisplay(FIXED_STUDY_HALL_FEE)}
                        readOnly
                        className="bg-gray-100 cursor-not-allowed"
                      />
                    </div>
                  </div>

                  {/* Borç Muacceliyet Tarihi */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold">Borç Muacceliyet Tarihi</h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="registrationDateMuacceliyetRenewal">Kayıt İşleminin Gerçekleştirildiği Tarih</Label>
                        <Input
                          id="registrationDateMuacceliyetRenewal"
                          type="date"
                          value={mainContractData.registrationDate}
                          readOnly
                          className="bg-gray-100 cursor-not-allowed"
                        />
                      </div>
                      <div>
                        <Label htmlFor="paymentDueDate">Ödemenin Yapılması Gereken Son Tarih</Label>
                        <Input
                          id="paymentDueDate"
                          type="date"
                          value={(() => {
                            if (mainContractData.registrationDate) {
                              const regDate = new Date(mainContractData.registrationDate)
                              const dueDate = new Date(regDate)
                              dueDate.setDate(dueDate.getDate() + 15)
                              return isoDateTR(dueDate)
                            }
                            return ""
                          })()}
                          readOnly
                          className="bg-gray-100 cursor-not-allowed"
                        />
                      </div>
                    </div>
                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                      <p className="text-sm font-semibold text-yellow-900">
                        MUACCELİYET TARİHİ SONRASI AYLIK GECİKME ZAMMI ORANI % 3,02 OLARAK UYGULANACAKTIR.
                      </p>
                    </div>
                  </div>

                  {/* Ödeme Planı */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold">Ödeme Planı {paymentMethod === "Havale" ? "(isteğe bağlı)" : "*"}</h3>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                      {plansForMethod(PAYMENT_PLANS, paymentMethod).map((plan) => (
                        <label key={plan} className="flex items-center gap-2 p-3 border rounded-md cursor-pointer hover:bg-gray-50">
                          <input
                            type="radio"
                            name="paymentPlan"
                            value={plan}
                            checked={mainContractData.paymentPlan === plan}
                            onChange={(e) => setMainContractData({ ...mainContractData, paymentPlan: e.target.value })}
                            className="w-4 h-4 flex-shrink-0"
                          />
                          <span className="text-xs">{plan}</span>
                        </label>
                      ))}
                    </div>
                  </div>



                  <PaymentStatusPicker
                    received={otherContractData.paymentReceived}
                    notReceived={otherContractData.paymentNotReceived}
                    onChange={(status) => setOtherContractData((prev) => ({ ...prev, ...status }))}
                  />

                  {/* İmza ve Tarih */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold">İmza ve Tarih</h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="contractDate">Tarih *</Label>
                        <Input
                          id="contractDate"
                          type="date"
                          value={mainContractData.contractDate}
                          readOnly
                          className="bg-gray-100 cursor-not-allowed"
                        />
                      </div>
                      <div>
                        <Label htmlFor="registrarName">Kaydı Yapan *</Label>
                        <Input
                          id="registrarName"
                          value={mainContractData.registrarName}
                          onChange={(e) => setMainContractData(prev => ({ ...prev, registrarName: formatPersonName(e.target.value) }))}
                          placeholder="Kaydı yapan kişinin adı soyadı"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Kitap ve Forma Sözleşmesi */}
            <Card>
              <CardHeader>
                <CardTitle className="text-green-600">Kitap ve Forma Sözleşmesi</CardTitle>
                <CardDescription>Öğrenci kitap ve forma sözleşmesi</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {/* Sınıf Bazlı Fiyat Tablosu */}
                  {getPriceTableForGrade() && (
                    <div className="border rounded-lg p-4 bg-gray-50">
                      <h4 className="font-semibold mb-3 text-gray-700">
                        {mainContractData.studentClass || "—"} - Kitap ve Forma Ücret Tablosu
                      </h4>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse">
                          <thead>
                            <tr className="bg-blue-100">
                              <th className="border border-gray-300 px-3 py-2 text-left text-sm font-semibold">Ay</th>
                              <th className="border border-gray-300 px-3 py-2 text-right text-sm font-semibold">Tutar (TL)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(getPriceTableForGrade()!).map(([month, price]) => (
                              <tr key={month} className="hover:bg-gray-100">
                                <td className="border border-gray-300 px-3 py-2 text-sm">{month}</td>
                                <td className="border border-gray-300 px-3 py-2 text-right text-sm font-medium">
                                  {price.toLocaleString('tr-TR')} ₺
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Ödeme Linki Butonu */}
                  <div>
                    <Button
                      type="button"
                      onClick={() => window.open('https://kitap.leventokullari.com', '_blank')}
                      className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      <ExternalLink className="h-4 w-4 mr-2" />
                      Ödeme Yapmak İçin Tıklayın
                    </Button>
                  </div>

                  <BookStatusPicker value={bookReceived} onChange={setBookReceived} />

                  {/* Eski Forma Alanları (Opsiyonel) */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="uniformSize">Forma Bedeni *</Label>
                      <Input
                        id="uniformSize"
                        value={otherContractData.uniformSize}
                        onChange={(e) => setOtherContractData({ ...otherContractData, uniformSize: e.target.value })}
                        placeholder="Örn: M, L, XL"
                      />
                    </div>
                    <div>
                      <Label htmlFor="uniformDeliveryDate">Teslimat Tarihi *</Label>
                      <Input
                        id="uniformDeliveryDate"
                        type="date"
                        value={otherContractData.uniformDeliveryDate}
                        onChange={(e) => setOtherContractData({ ...otherContractData, uniformDeliveryDate: e.target.value })}
                      />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="uniformItems">Teslim Edilecek Formalar *</Label>
                    <div className="space-y-2 mt-2">
                      {['eşofman takımı', 'eşofman takımı + 2 tişört', 'tişört 2 adet'].map((item) => (
                        <label key={item} className="flex items-center">
                          <input
                            type="checkbox"
                            className="mr-2"
                            checked={otherContractData.uniformItems.includes(item)}
                            onChange={(e) => {
                              const currentItems = otherContractData.uniformItems || []
                              if (e.target.checked) {
                                setOtherContractData({ ...otherContractData, uniformItems: [...currentItems, item] })
                              } else {
                                setOtherContractData({ ...otherContractData, uniformItems: currentItems.filter(i => i !== item) })
                              }
                            }}
                          />
                          {item}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>



            {/* Kaydet ve PDF İndir Butonları */}
            <div className="flex gap-2">
              <Button 
                onClick={handleDownloadCombinedPDF} 
                variant="outline"
                disabled={hasExistingRenewal}
              >
                <Download className="h-4 w-4 mr-2" />
                {hasExistingRenewal ? "Kayıt Yenileme Yapılamaz" : "Tüm Sözleşmeleri PDF İndir ve Kaydet"}
              </Button>
            </div>
          </>
        )}
      </div>

      {selectedStudent && feeDialogOpen && (
        <FeeQuoteDialog
          studentName={`${selectedStudent.firstName} ${selectedStudent.lastName}`}
          gradeLabel={mainContractData.studentClass}
          yearLabel={renewalTarget?.label}
          fees={feeQuote.fees}
          status={feeQuote.status}
          alreadyRenewed={hasExistingRenewal}
          onRetry={() => void loadStudentDetails(selectedStudent.id)}
          onClose={() => setFeeDialogOpen(false)}
          onProceed={proceedToContract}
        />
      )}
    </div>
  )
}