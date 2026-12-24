"use client"
import { notify } from "@/lib/notify"
import { isoDateTR } from "@/lib/dates"

import { useState, useEffect, useCallback } from "react"
import { usePathname } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PaymentStatusPicker } from "@/components/registration/PaymentStatusPicker"
import { paymentPlansIncluding } from "@/lib/payment-plans"
import { ArrowLeft, Save, ExternalLink, Lock } from "lucide-react"
import Link from "next/link"
import { getRenewalTargetYearFromList, type AcademicYearListItem } from "@/lib/academic-year-ui"
import { PaymentMethodPicker } from "@/components/registration/PaymentMethodPicker"
import { feeForMethod, parsePaymentMethod, planAfterMethodChange, plansForMethod, type PaymentMethod } from "@/lib/payment-method"
import type { FeeQuote } from "@/lib/students/fee-quote"
import { canEditTuitionFeesInBrowser } from "@/lib/students/tuition-access"
import { BookStatusPicker } from "@/components/registration/BookStatusPicker"
import { RenewalGradeExplainer } from "@/components/registration/RenewalGradeExplainer"

interface ContractData {
  // Öğrenci ve Sözleşme Bilgileri
  studentName: string
  studentClass: string
  studentTC: string
  studentBirthDate: string
  schoolLicenseNo: string
  contractNo: string
  registrationResponsible: string
  registrationDate: string
  
  // Sözleşme Metni
  contractStudentName: string
  contractParentName: string
  
  // Ödeme Bilgileri - Kurumun İlan Ettiği Ücretler
  announcedTuitionFee: string
  announcedClothingFee: string
  announcedCourseFee: string
  announcedStudyHallFee: string
  announcedTotal: string
  
  // Ödeme Bilgileri - Öğrenci İçin Belirlenen Ücretler
  studentTuitionFee: string
  studentClothingFee: string
  studentCourseFee: string
  studentStudyHallFee: string
  studentTotal: string
  
  // Ödeme Planı ve Muacceliyet
  academicYear: string
  academicYearId: string
  paymentMethod?: PaymentMethod
  paymentPlan: string
  paymentDueDate: string
  
  // İmza ve Tarih
  parentSignature: string
  contractDate: string
  registrarName: string
  registrarSignature: string
}

interface OtherContractData {
  uniformSize: string
  uniformPrice: string
  uniformDeliveryDate: string
  uniformItems: string[]
  paymentReceived: boolean
  paymentNotReceived: boolean
}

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
    "Ağustos": 54290,
    "Eylül": 55917,
  },
  "11. Sınıf": {
    "Şubat": 45492,
    "Mart": 46852,
    "Nisan": 48253,
    "Mayıs": 49695,
    "Haziran": 51181,
    "Temmuz": 52712,
    "Ağustos": 54290,
    "Eylül": 55917,
  },
  "12. Sınıf": {
    "Şubat": 45492,
    "Mart": 46852,
    "Nisan": 48253,
    "Mayıs": 49695,
    "Haziran": 51181,
    "Temmuz": 52712,
    "Ağustos": 54290,
    "Eylül": 55917,
  },
}

export default function EditRenewalPage({ params }: { params: Promise<{ id: string }> }) {
  const pathname = usePathname()
  const [contract, setContract] = useState<ContractData | null>(null)
  const [otherContractData, setOtherContractData] = useState<OtherContractData>({
    uniformSize: "",
    uniformPrice: "",
    uniformDeliveryDate: "",
    uniformItems: [],
    paymentReceived: false,
    paymentNotReceived: false,
  })
  const [bookReceived, setBookReceived] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [profileFees, setProfileFees] = useState<FeeQuote | null>(null)
  /** Sözleşmedeki tutarları yalnızca kurucu ve sistem yöneticisi değiştirir (sunucu da doğrular) */
  const [canEditFees, setCanEditFees] = useState(false)
  useEffect(() => {
    setCanEditFees(canEditTuitionFeesInBrowser())
  }, [])
  const [contractId, setContractId] = useState<string>("")
  const [studentId, setStudentId] = useState<string>("")
  const [studentAddress, setStudentAddress] = useState<string>("") // Öğrenci adresi için state
  const [currentStudentGrade, setCurrentStudentGrade] = useState<string>("")
  const [renewalTarget, setRenewalTarget] = useState<{
    id: string
    name: string
    label: string
  } | null>(null)
  const [renewalYearLoading, setRenewalYearLoading] = useState(true)

  // URL'den ID'yi al
  useEffect(() => {
    let isMounted = true
    
    const extractIdFromPath = async () => {
      try {
        const pathId = pathname?.split('/').pop() || ""
        let id = pathId
        if (!id || id === "edit-renewal") {
          const resolvedParams = await params
          id = resolvedParams.id
        }
        
        if (id && isMounted) {
          setContract(null)
          setLoading(true)
          setContractId(id)
        }
      } catch (error) {
        console.error("[Edit Renewal] Error extracting ID:", error)
      }
    }
    
    extractIdFromPath()
    
    return () => {
      isMounted = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setRenewalYearLoading(true)
      try {
        const res = await fetch("/api/neredeyiz/academic-years?forContracts=1")
        if (!res.ok) throw new Error("academic-years")
        const data = (await res.json()) as AcademicYearListItem[]
        if (cancelled) return
        const t = getRenewalTargetYearFromList(Array.isArray(data) ? data : [])
        setRenewalTarget(t)
      } catch {
        if (!cancelled) setRenewalTarget(null)
      } finally {
        if (!cancelled) setRenewalYearLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return ""
    try {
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

  const formatDateForDisplay = (date: string | Date | null | undefined) => {
    if (!date) return ""
    try {
      if (typeof date === "string" && date.includes('.') && date.length === 10) {
        return date
      }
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

  // Öğrencinin sınıfına göre fiyat tablosunu al
  const getPriceTableForGrade = () => {
    if (!contract) return null
    const grade = contract.studentClass
    if (!grade) return null
    return bookAndUniformPrices[grade] || null
  }

  const fetchContract = useCallback(async () => {
    if (!contractId) return
    
    try {
      setLoading(true)
      
      const response = await fetch(`/api/renewals/${contractId}`)
      if (!response.ok) {
        console.error("[Edit Renewal] Failed to fetch contract:", response.status)
        setLoading(false)
        return
      }
      
      const data = await response.json()
      const fetchedStudentId = data.studentId
      if (!fetchedStudentId) {
        console.error("[Edit Renewal] Student ID not found")
        setLoading(false)
        return
      }
      setStudentId(fetchedStudentId)
      
      const studentData = data.student
      if (!studentData) {
        console.error("[Edit Renewal] Student data not found")
        setLoading(false)
        return
      }
      
      // Öğrenci adresini sakla
      setStudentAddress(studentData.address || "")
      setCurrentStudentGrade(studentData.grade || "")
      setProfileFees({
        feeMeb: studentData.feeMeb ?? null,
        feeTransfer: studentData.feeTransfer ?? null,
        feeCreditCard: studentData.feeCreditCard ?? null,
      })
      
      const contractData = data.contractData || {}
      const rawYearLabel = String((contractData as Record<string, unknown>).academicYear ?? "").trim()
      let academicYearIdVal = String((contractData as Record<string, unknown>).academicYearId ?? "").trim()
      try {
          const yRes = await fetch("/api/neredeyiz/academic-years?forContracts=1")
        if (yRes.ok) {
          const list = (await yRes.json()) as AcademicYearListItem[]
          const t = getRenewalTargetYearFromList(Array.isArray(list) ? list : [])
          if (t && rawYearLabel === t.label) {
            academicYearIdVal = t.id
          }
        }
      } catch {
        /* yine de yükle */
      }

      // Ana sözleşme verilerini güncelle
      const updatedContractData: ContractData = {
        studentName: contractData.studentName || `${studentData.firstName || ""} ${studentData.lastName || ""}`.trim(),
        studentClass: contractData.studentClass || studentData.grade || "",
        studentTC: contractData.studentTC || studentData.tcNumber || "",
        studentBirthDate: contractData.studentBirthDate || formatDate(studentData.birthDate),
        schoolLicenseNo: contractData.schoolLicenseNo || "",
        contractNo: contractData.contractNo || "",
        registrationResponsible: contractData.registrationResponsible || "",
        registrationDate: contractData.registrationDate || isoDateTR(),
        contractStudentName: contractData.contractStudentName || `${studentData.firstName || ""} ${studentData.lastName || ""}`.trim(),
        contractParentName: contractData.contractParentName || "",
        announcedTuitionFee: contractData.announcedTuitionFee || "",
        announcedClothingFee: contractData.announcedClothingFee || "",
        announcedCourseFee: contractData.announcedCourseFee || "",
        announcedStudyHallFee: contractData.announcedStudyHallFee || "",
        announcedTotal: contractData.announcedTotal || "",
        studentTuitionFee: contractData.studentTuitionFee || "",
        studentClothingFee: contractData.studentClothingFee || "",
        studentCourseFee: contractData.studentCourseFee || "",
        studentStudyHallFee: contractData.studentStudyHallFee || "",
        studentTotal: contractData.studentTotal || "",
        academicYear: contractData.academicYear || "",
        academicYearId: academicYearIdVal,
        paymentMethod: parsePaymentMethod(contractData.paymentMethod) ?? undefined,
        paymentPlan: contractData.paymentPlan || "",
        paymentDueDate: contractData.paymentDueDate || "",
        parentSignature: contractData.parentSignature || "",
        contractDate: contractData.contractDate || isoDateTR(),
        registrarName: contractData.registrarName || "",
        registrarSignature: contractData.registrarSignature || "",
      }
      
      setContract(updatedContractData)
      setBookReceived(typeof contractData.bookReceived === "boolean" ? contractData.bookReceived : null)
      
      // Yan sözleşmeleri çek
      const uniformRes = await fetch(`/api/uniform-contracts?studentId=${fetchedStudentId}`)
      if (uniformRes.ok) {
        const uniforms = await uniformRes.json()
        if (uniforms.length > 0) {
          const uniformData = uniforms[0].contractData as Record<string, unknown>
          setOtherContractData({
            uniformSize: (uniformData.uniformSize as string) || "",
            uniformPrice: (uniformData.uniformPrice as string) || "",
            uniformDeliveryDate: (uniformData.deliveryDate as string) || (uniformData.uniformDeliveryDate as string) || "",
            uniformItems: Array.isArray(uniformData.uniformItems) ? (uniformData.uniformItems as string[]) : [],
            paymentReceived: (uniformData.paymentReceived as boolean) || false,
            paymentNotReceived: (uniformData.paymentNotReceived as boolean) || false,
          })
        }
      }
      
    } catch (error) {
      console.error("Error fetching contract:", error)
    } finally {
      setLoading(false)
    }
  }, [contractId])

  useEffect(() => {
    if (contractId) {
      fetchContract()
    }
  }, [contractId, fetchContract])

  const handleSave = async () => {
    if (!contract || !studentId) return

    setSaving(true)
    try {
      // Öğrenci bilgilerini güncelle (ad, TC, doğum tarihi, adres).
      // Kayıt yenileme hedef sınıfı (studentClass) sözleşmede kilitlidir; API tarafından değiştirilemez.
      const studentNameParts = contract.studentName?.split(" ") || []
      const firstName = studentNameParts[0] || ""
      const lastName = studentNameParts.slice(1).join(" ") || ""
      
      const studentUpdateData: Record<string, unknown> = {
        firstName,
        lastName,
        tcNumber: contract.studentTC || "",
        birthDate: contract.studentBirthDate || undefined,
        address: studentAddress || "", // Mevcut adresi koru
      }
      
      // Öğrenci bilgilerini güncelle
      const studentResponse = await fetch(`/api/students/${studentId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(studentUpdateData),
      })
      
      if (!studentResponse.ok) {
        const errorData = await studentResponse.json().catch(() => ({}))
        const errorMessage = errorData.error || "Öğrenci bilgileri güncellenirken hata oluştu"
        console.error("Error updating student:", errorMessage)
        
        // TC numarası çakışması varsa kullanıcıya açık bir mesaj göster
        if (errorData.code === "TC_NUMBER_EXISTS") {
          notify(`⚠️ TC Numarası Güncellenemedi!\n\n${errorMessage}\n\nLütfen TC numarasını kontrol edin veya önce diğer öğrencinin TC numarasını değiştirin.`)
          setSaving(false)
          return // TC numarası güncellenemediyse sözleşmeyi de kaydetme
        } else {
          // Diğer hatalar için de kullanıcıya bilgi ver
          notify(`⚠️ Öğrenci Bilgileri Güncellenemedi!\n\n${errorMessage}`)
          setSaving(false)
          return
        }
      }

      const studentData = await studentResponse.json()
      // Merge yapıldıysa sözleşme artık başka öğrenciye bağlı; tüm API çağrılarında o öğrenci id'sini kullan
      const effectiveStudentId = (studentData.merged && studentData.student?.id) ? studentData.student.id : studentId
      
      // Ana sözleşmeyi güncelle
      const response = await fetch(`/api/renewals/${contractId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ contractData: { ...contract, ...(bookReceived !== null && { bookReceived }) } }),
      })

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}))
        notify(errBody.error || "Sözleşme güncellenirken bir hata oluştu.")
        return
      }

      // Yan sözleşmeleri güncelle (uniform contract) — merge sonrası hedef öğrenci id'si kullan
      const uniformContractsRes = await fetch(`/api/uniform-contracts?studentId=${effectiveStudentId}`)
      if (uniformContractsRes.ok) {
        const uniformContracts = await uniformContractsRes.json()
        if (uniformContracts.length > 0) {
          const uniformContractId = uniformContracts[0].id
          await fetch(`/api/uniform-contracts/${uniformContractId}`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              contractData: {
                studentName: contract.studentName,
                tcNumber: contract.studentTC,
                studentClass: contract.studentClass,
                uniformSize: otherContractData.uniformSize,
                uniformPrice: otherContractData.uniformPrice,
                deliveryDate: otherContractData.uniformDeliveryDate,
                uniformItems: otherContractData.uniformItems,
                paymentReceived: otherContractData.paymentReceived,
                paymentNotReceived: otherContractData.paymentNotReceived,
              }
            }),
          })
        } else {
          // Yan sözleşme yoksa oluştur
          await fetch(`/api/uniform-contracts`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              studentId: effectiveStudentId,
              contractData: {
                studentName: contract.studentName,
                tcNumber: contract.studentTC,
                studentClass: contract.studentClass,
                uniformSize: otherContractData.uniformSize,
                uniformPrice: otherContractData.uniformPrice,
                deliveryDate: otherContractData.uniformDeliveryDate,
                uniformItems: otherContractData.uniformItems,
                paymentReceived: otherContractData.paymentReceived,
                paymentNotReceived: otherContractData.paymentNotReceived,
              }
            }),
          })
        }
      }

      if (studentData.merged) {
        notify("Sözleşme bu öğrenciye bağlandı. Listede \"2 sözleşme\" (veya ilgili sayı) olarak görünecektir.")
      } else {
        notify("Sözleşme başarıyla güncellendi!")
      }
      window.location.href = "/renewal/list"
    } catch (error) {
      console.error("Error updating contract:", error)
      notify("Sözleşme güncellenirken bir hata oluştu.")
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="p-6">
        <div className="text-center">Yükleniyor...</div>
      </div>
    )
  }

  if (!contract) {
    return (
      <div className="p-6">
        <div className="text-center text-red-600">Sözleşme bulunamadı</div>
      </div>
    )
  }

  return (
    <div className="p-6">
      <div className="mb-6">
        <div className="flex items-center gap-4 mb-4">
          <Link href="/renewal/list">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Geri Dön
            </Button>
          </Link>
          <h1 className="text-3xl font-bold text-gray-900">Kayıt Yenileme Sözleşmesi Düzenle</h1>
        </div>
        <p className="text-gray-600">Sözleşme bilgilerini düzenleyin ve kaydedin</p>
      </div>

      <div className="max-w-7xl mx-auto space-y-6">
        <RenewalGradeExplainer compact />
        {/* Ana Sözleşme Formu */}
        <Card>
          <CardHeader>
            <CardTitle className="text-blue-600">EĞİTİM ÖĞRETİM HİZMET SÖZLEŞMESİ</CardTitle>
            <CardDescription>Ana sözleşme formu - Öğrenci ve ödeme bilgileri</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {/* Öğrenci ve Sözleşme Bilgileri */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="studentName">Öğrenci Adı</Label>
                  <Input
                    id="studentName"
                    value={contract.studentName}
                    onChange={(e) => setContract({ ...contract, studentName: e.target.value })}
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <Label htmlFor="currentStudentGrade">Mevcut sınıf (bu yıl)</Label>
                  <Input
                    id="currentStudentGrade"
                    readOnly
                    tabIndex={-1}
                    value={currentStudentGrade || "—"}
                    className="mt-1.5 bg-muted/60 cursor-default"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <Label htmlFor="studentClass">Kayıt yenileme hedef sınıfı</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Sözleşme kaydındaki hedef sınıf; düzenlemede değiştirilemez.
                  </p>
                  <Input
                    id="studentClass"
                    readOnly
                    tabIndex={-1}
                    value={contract.studentClass || "—"}
                    className="mt-1.5 bg-muted/60 cursor-default"
                  />
                </div>
                <div>
                  <Label htmlFor="studentTC">TC</Label>
                  <Input
                    id="studentTC"
                    value={contract.studentTC}
                    onChange={(e) => setContract({ ...contract, studentTC: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="studentBirthDate">Doğum Tarihi (GG.AA.YYYY)</Label>
                  <Input
                    id="studentBirthDate"
                    type="text"
                    value={formatDateForDisplay(contract.studentBirthDate)}
                    onChange={(e) => {
                      let value = e.target.value.replace(/\D/g, '')
                      if (value.length > 8) value = value.slice(0, 8)
                      
                      let formatted = value
                      if (value.length > 2) {
                        formatted = value.slice(0, 2) + '.' + value.slice(2)
                      }
                      if (value.length > 4) {
                        formatted = value.slice(0, 2) + '.' + value.slice(2, 4) + '.' + value.slice(4)
                      }
                      
                      let isoDate = formatted
                      if (value.length === 8) {
                        const day = value.slice(0, 2)
                        const month = value.slice(2, 4)
                        const year = value.slice(4, 8)
                        isoDate = `${year}-${month}-${day}`
                      }
                      
                      setContract({ ...contract, studentBirthDate: isoDate })
                    }}
                    placeholder="GG.AA.YYYY (örn: 12.07.2016)"
                    maxLength={10}
                  />
                </div>
                <div>
                  <Label>Okul Ruhsat No</Label>
                  <div className="flex gap-2 mt-1">
                    <Button
                      type="button"
                      variant={contract.schoolLicenseNo === "574450" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setContract({ ...contract, schoolLicenseNo: "574450" })}
                    >
                      Anadolu Lisesi
                    </Button>
                    <Button
                      type="button"
                      variant={contract.schoolLicenseNo === "574451" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setContract({ ...contract, schoolLicenseNo: "574451" })}
                    >
                      Fen Lisesi
                    </Button>
                    <Button
                      type="button"
                      variant={contract.schoolLicenseNo === "574449" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setContract({ ...contract, schoolLicenseNo: "574449" })}
                    >
                      Ortaokul
                    </Button>
                  </div>
                  {contract.schoolLicenseNo && (
                    <div className="mt-2 text-sm text-gray-600">
                      Seçilen Ruhsat No: <span className="font-semibold">{contract.schoolLicenseNo}</span>
                    </div>
                  )}
                </div>
                <div>
                  <Label htmlFor="contractNo">Sözleşme No</Label>
                  <Input
                    id="contractNo"
                    value={contract.contractNo}
                    readOnly
                    className="bg-gray-100 cursor-not-allowed"
                  />
                </div>
                <div>
                  <Label htmlFor="registrationResponsible">Kayıt/Kayıt Yenileme Sorumlusu</Label>
                  <Input
                    id="registrationResponsible"
                    value={contract.registrationResponsible}
                    onChange={(e) => setContract({ ...contract, registrationResponsible: e.target.value })}
                    placeholder="Kayıt sorumlusunun adı soyadı"
                  />
                </div>
                <div>
                  <Label htmlFor="registrationDate">Kayıt/Kayıt Yenileme Tarihi</Label>
                  <Input
                    id="registrationDate"
                    type="date"
                    value={contract.registrationDate}
                    onChange={(e) => setContract({ ...contract, registrationDate: e.target.value })}
                  />
                </div>
              </div>

              {/* Ödeme Bilgileri */}
              <div className="space-y-4">
                <div className="flex justify-between items-center gap-4 flex-wrap">
                  <div className="flex flex-col gap-2 flex-1 min-w-[240px]">
                    <h3 className="text-lg font-semibold">ÖDEME BİLGİLERİ — Kayıt yenileme öğretim yılı</h3>
                    <p className="text-xs text-gray-600">
                      Yeni kayıt yenileme yalnızca aktif yılı takip eden bir sonraki akademik yıl için yapılır. Bu
                      kaydı güncel hedef yıla çekmek için düğmeyi kullanın; mevcut yılı koruyarak sadece ücret
                      alanlarını düzenleyebilirsiniz.
                    </p>
                    {renewalYearLoading ? (
                      <p className="text-sm text-gray-500">Akademik yıllar yükleniyor…</p>
                    ) : renewalTarget ? (
                      <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/80 p-3 text-sm">
                        <p>
                          <span className="font-medium">Güncel yenileme hedefi:</span> {renewalTarget.name}{" "}
                          <span className="text-indigo-700">({renewalTarget.label})</span>
                        </p>
                        <p className="text-gray-600">
                          Bu kayıttaki öğretim yılı:{" "}
                          <span className="font-medium text-gray-900">
                            {contract.academicYear || "—"}
                          </span>
                        </p>
                        {contract.academicYear !== renewalTarget.label ||
                        contract.academicYearId !== renewalTarget.id ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full sm:w-auto"
                            onClick={() =>
                              setContract({
                                ...contract,
                                academicYear: renewalTarget.label,
                                academicYearId: renewalTarget.id,
                              })
                            }
                          >
                            Güncel yenileme yılına güncelle
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-sm text-amber-700">
                        Yenileme hedef yılı tanımlı değil (aktif + sıradaki akademik yıl gerekir). Kayıttaki mevcut
                        yıl korunur.
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const announced = [
                        parseFloat(contract.announcedTuitionFee) || 0,
                        parseFloat(contract.announcedClothingFee) || 0,
                        parseFloat(contract.announcedCourseFee) || 0,
                        parseFloat(contract.announcedStudyHallFee) || 0
                      ]
                      const student = [
                        parseFloat(contract.studentTuitionFee) || 0,
                        parseFloat(contract.studentClothingFee) || 0,
                        parseFloat(contract.studentCourseFee) || 0,
                        parseFloat(contract.studentStudyHallFee) || 0
                      ]
                      const announcedTotal = announced.reduce((a, b) => a + b, 0)
                      const studentTotal = student.reduce((a, b) => a + b, 0)
                      setContract({
                        ...contract,
                        announcedTotal: announcedTotal.toString(),
                        studentTotal: studentTotal.toString()
                      })
                    }}
                    className={canEditFees ? "text-xs" : "hidden"}
                  >
                    Toplamı Hesapla
                  </Button>
                </div>
                
                {!canEditFees && (
                  <p className="flex items-center gap-2 text-sm text-gray-600">
                    <Lock className="h-4 w-4 shrink-0" />
                    Tutarları yalnızca kurucu ve sistem yöneticisi değiştirebilir.
                  </p>
                )}
                {/* Geçmiş dönemlerin sözleşmesinde ödeme şekli değiştirilmez */}
                {renewalTarget && contract.academicYear === renewalTarget.label && (
                  <PaymentMethodPicker
                    value={contract.paymentMethod ?? null}
                    fees={profileFees}
                    canEditFees={canEditFees}
                    required={false}
                    onChange={(method) => {
                      setContract({
                        ...contract,
                        paymentMethod: method,
                        studentTuitionFee: feeForMethod(profileFees, method) ?? contract.studentTuitionFee,
                        paymentPlan: planAfterMethodChange(contract.paymentPlan, method) || (method === "Havale" ? "Havale" : ""),
                      })
                    }}
                  />
                )}
                <div className="grid grid-cols-3 gap-4">
                  <div className="font-semibold">Ücret Türü</div>
                  <div className="font-semibold text-center">Meb&apos;in Belirlediği Ücret (KDV Dahil)</div>
                  <div className="font-semibold text-center">Öğrenci Ücreti (KDV Dahil)</div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>Öğrenim Ücreti</div>
                  <Input
                    value={contract.announcedTuitionFee}
                    onChange={(e) => setContract({ ...contract, announcedTuitionFee: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                  />
                  <Input
                    value={contract.studentTuitionFee}
                    onChange={(e) => setContract({ ...contract, studentTuitionFee: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>KIYAFET ÜCRETİ</div>
                  <Input
                    value={contract.announcedClothingFee}
                    onChange={(e) => setContract({ ...contract, announcedClothingFee: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                  />
                  <Input
                    value={contract.studentClothingFee}
                    onChange={(e) => setContract({ ...contract, studentClothingFee: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="pl-4">Takviye Kursu Ücreti</div>
                  <Input
                    value={contract.announcedCourseFee}
                    onChange={(e) => setContract({ ...contract, announcedCourseFee: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                  />
                  <Input
                    value={contract.studentCourseFee}
                    onChange={(e) => setContract({ ...contract, studentCourseFee: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="pl-4">Etüt Ücreti</div>
                  <Input
                    value={contract.announcedStudyHallFee}
                    onChange={(e) => setContract({ ...contract, announcedStudyHallFee: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                  />
                  <Input
                    value={contract.studentStudyHallFee}
                    onChange={(e) => setContract({ ...contract, studentStudyHallFee: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? undefined : "bg-gray-100 cursor-not-allowed"}
                  />
                </div>

                <div className="grid grid-cols-3 gap-4 font-semibold">
                  <div>ÜCRETLER TOPLAMI</div>
                  <Input
                    value={contract.announcedTotal}
                    onChange={(e) => setContract({ ...contract, announcedTotal: e.target.value })}
                    placeholder="0"
                    readOnly={!canEditFees}
                    className={canEditFees ? "font-semibold" : "font-semibold bg-gray-100 cursor-not-allowed"}
                  />
                  <div>
                    <Label htmlFor="studentTotal" className="text-xs font-normal text-gray-500 block mb-1">Öğrenci için belirlenen ücret (toplam)</Label>
                    <Input
                      id="studentTotal"
                      value={contract.studentTotal}
                      onChange={(e) => setContract({ ...contract, studentTotal: e.target.value })}
                      placeholder="0"
                      readOnly={!canEditFees}
                      className={canEditFees ? "font-semibold" : "font-semibold bg-gray-100 cursor-not-allowed"}
                    />
                  </div>
                </div>
              </div>

              {/* Borç Muacceliyet Tarihi */}
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">Borç Muacceliyet Tarihi</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="registrationDateMuacceliyet">Kayıt İşleminin Gerçekleştirildiği Tarih</Label>
                    <Input
                      id="registrationDateMuacceliyet"
                      type="date"
                      value={contract.registrationDate}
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
                        if (contract.registrationDate) {
                          const regDate = new Date(contract.registrationDate)
                          const dueDate = new Date(regDate)
                          dueDate.setDate(dueDate.getDate() + 15)
                          return isoDateTR(dueDate)
                        }
                        return contract.paymentDueDate || ""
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
                <h3 className="text-lg font-semibold">Ödeme Planı</h3>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {plansForMethod(paymentPlansIncluding(contract.paymentPlan), contract.paymentMethod ?? null).map((plan) => (
                    <label key={plan} className="flex items-center gap-2 p-3 border rounded-md cursor-pointer hover:bg-gray-50">
                      <input
                        type="radio"
                        name="paymentPlan"
                        value={plan}
                        checked={contract.paymentPlan === plan}
                        onChange={(e) => setContract({ ...contract, paymentPlan: e.target.value })}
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
                    <Label htmlFor="contractDate">Tarih</Label>
                    <Input
                      id="contractDate"
                      type="date"
                      value={contract.contractDate}
                      readOnly
                      className="bg-gray-100 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <Label htmlFor="registrarName">Kaydı Yapan</Label>
                    <Input
                      id="registrarName"
                      value={contract.registrarName}
                      onChange={(e) => setContract({ ...contract, registrarName: e.target.value })}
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
                    {contract.studentClass || "Sınıf Seçilmemiş"} - Kitap ve Forma Ücret Tablosu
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

              {/* Forma Alanları */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="uniformSize">Forma Bedeni</Label>
                  <Input
                    id="uniformSize"
                    value={otherContractData.uniformSize}
                    onChange={(e) => setOtherContractData({ ...otherContractData, uniformSize: e.target.value })}
                    placeholder="Örn: M, L, XL"
                  />
                </div>
                <div>
                  <Label htmlFor="uniformDeliveryDate">Teslimat Tarihi</Label>
                  <Input
                    id="uniformDeliveryDate"
                    type="date"
                    value={otherContractData.uniformDeliveryDate}
                    onChange={(e) => setOtherContractData({ ...otherContractData, uniformDeliveryDate: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="uniformItems">Teslim Edilecek Formalar</Label>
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

        {/* Kaydet Butonu */}
        <div className="flex gap-4">
          <Button onClick={handleSave} disabled={saving} className="flex-1">
            <Save className="h-4 w-4 mr-2" />
            {saving ? "Kaydediliyor..." : "Değişiklikleri Kaydet"}
          </Button>
          <Link href="/renewal/list" className="flex-1">
            <Button variant="outline" className="w-full">
              İptal
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
