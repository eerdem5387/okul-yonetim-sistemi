"use client"

import { useState } from "react"
import { ArrowRight, Loader2, UserRoundPen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CopyAddressButton } from "@/components/registration/CopyAddressButton"
import { notify } from "@/lib/notify"
import { formatPersonName, formatTcInput } from "@/lib/registration-form-validation"
import {
  missingParentInfo,
  normalizeParentPhone,
  PARENT_INFO_GROUPS,
  type ParentInfo,
  type ParentInfoKey,
  type ParentInfoValues,
} from "@/lib/students/parent-info"
import { cn } from "@/lib/utils"

/** Kayıt yenilemede sözleşmeden önce eksik anne ve baba bilgilerini tamamlatır; öğrenci kaydına yazar. */
export function ParentInfoForm({
  student,
  onSaved,
}: {
  student: ParentInfo & { id: string; address: string }
  onSaved: (values: ParentInfoValues) => void
}) {
  // Yalnızca eksiği olan velinin bilgileri istenir; form açıkken alanlar kaybolmasın diye başta belirlenir
  const [groups] = useState(() => {
    const missing = new Set(missingParentInfo(student).map((m) => m.key))
    return PARENT_INFO_GROUPS.filter((g) => g.fields.some((f) => missing.has(f.key)))
  })
  const [values, setValues] = useState<ParentInfoValues>(() => {
    const initial = {} as ParentInfoValues
    for (const { fields, deceasedKey } of PARENT_INFO_GROUPS) {
      initial[deceasedKey] = student[deceasedKey] === true
      for (const { key, kind } of fields) {
        initial[key] = kind === "phone" ? normalizeParentPhone(student[key]) : (student[key] ?? "").trim()
      }
    }
    return initial
  })
  const [saving, setSaving] = useState(false)

  const missing = missingParentInfo({ ...values, tcNumber: student.tcNumber })
  const missingKeys = new Set(missing.map((m) => m.key))

  const change = (key: ParentInfoKey, kind: "text" | "tc" | "phone", raw: string) => {
    const value =
      kind === "tc" ? formatTcInput(raw) : kind === "phone" ? normalizeParentPhone(raw) : key.endsWith("Name") ? formatPersonName(raw) : raw
    setValues((v) => ({ ...v, [key]: value }))
  }

  const save = async () => {
    if (missing.length > 0) {
      document.getElementById(`veli-${missing[0].key}`)?.focus()
      return
    }
    setSaving(true)
    try {
      const trimmed = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v])) as ParentInfoValues
      const res = await fetch(`/api/students/${student.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(trimmed),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        notify(data.error || "Bilgiler kaydedilemedi, tekrar deneyin.", "error")
        return
      }
      notify("Anne ve baba bilgileri kaydedildi.", "success")
      onSaved(trimmed)
    } catch {
      notify("Bilgiler kaydedilemedi. İnternet bağlantınızı kontrol edin.", "error")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card id="veli-bilgileri" className="scroll-mt-4 border-2 border-amber-400">
      <CardHeader className="rounded-t-xl bg-amber-50">
        <CardTitle className="flex items-center gap-2 text-amber-900">
          <UserRoundPen className="h-5 w-5" />
          Önce anne ve baba bilgilerini tamamlayın
        </CardTitle>
        <CardDescription className="text-amber-900/80">
          Sözleşme formu, eksik bilgiler tamamlanınca açılır. Girdikleriniz öğrencinin kaydına da işlenir.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 pt-6">
        {groups.map(({ title, fields, deceasedKey }) => (
          <fieldset key={title}>
            <legend className="mb-2 text-lg font-semibold text-gray-900">{title} Bilgileri</legend>
            <label className="mb-3 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-800">
              <input
                type="checkbox"
                aria-label={`${title} vefat`}
                className="h-4 w-4"
                checked={values[deceasedKey]}
                onChange={(e) => setValues((v) => ({ ...v, [deceasedKey]: e.target.checked }))}
              />
              Vefat
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {fields.map(({ key, label, kind }) => {
                const isMissing = missingKeys.has(key)
                const isAddress = key.endsWith("Address")
                return (
                  <div key={key} className={cn("space-y-1", isAddress && "sm:col-span-2")}>
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`veli-${key}`}>{label}{!values[deceasedKey] && " *"}</Label>
                      {isAddress && <CopyAddressButton source={student.address} onCopy={(v) => change(key, kind, v)} />}
                    </div>
                    <Input
                      id={`veli-${key}`}
                      value={values[key]}
                      onChange={(e) => change(key, kind, e.target.value)}
                      inputMode={kind === "text" ? undefined : "numeric"}
                      placeholder={kind === "tc" ? "11 haneli TC" : kind === "phone" ? "5XXXXXXXXX" : undefined}
                      aria-invalid={isMissing}
                      className={cn(isMissing && "border-amber-500 bg-amber-50/60")}
                    />
                    {isMissing && (
                      <p className="text-xs font-medium text-amber-700">
                        {!values[key].trim()
                          ? "Eksik"
                          : kind === "tc"
                            ? "Geçerli, 11 haneli TC yazın"
                            : kind === "phone"
                              ? "10 haneli telefon yazın (5XXXXXXXXX)"
                              : "Gerçek bilgiyi yazın"}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </fieldset>
        ))}
        <div className="flex flex-col items-stretch gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-gray-600" aria-live="polite">
            {missing.length > 0 ? `Tamamlanması gereken ${missing.length} bilgi var.` : "Bütün bilgiler tamam."}
          </p>
          <Button type="button" onClick={() => void save()} disabled={saving} className="h-12 px-6 text-base">
            {saving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : null}
            {missing.length > 0 ? "Eksik bilgiye git" : "Kaydet ve sözleşmeye geç"}
            {!saving && <ArrowRight className="ml-2 h-5 w-5" />}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
