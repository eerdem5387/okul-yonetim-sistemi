"use client"

import { useEffect, useState } from "react"
import { KeyRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { getAuthHeaders } from "@/components/hr/hr-utils"
import { fetchPermissionsMe } from "@/lib/permissions/client"

type Target = { kind: "staff"; staffId: string } | { kind: "parent"; studentId: string }

/** Sunucudaki yetki kuralıyla aynı (api/auth/admin-reset-password); asıl kontrol sunucudadır. */
const ALLOWED: Record<Target["kind"], string[]> = {
  staff: ["SUPER_ADMIN", "MUDUR", "KURUCU"],
  parent: ["SUPER_ADMIN", "MUDUR", "KURUCU", "MUDUR_YARDIMCISI", "OGRENCI_ISLERI"],
}

/** Geçici şifre üretir. Şifre yalnızca bir kez gösterilir. */
export function ResetPasswordButton({ target, name }: { target: Target; name: string }) {
  const [allowed, setAllowed] = useState(false)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [temporary, setTemporary] = useState("")

  useEffect(() => {
    if (ALLOWED[target.kind].includes(localStorage.getItem("staff_department") ?? "")) {
      setAllowed(true)
      return
    }
    void fetchPermissionsMe().then((me) => setAllowed(Boolean(me?.isSuperAdmin)))
  }, [target.kind])

  if (!allowed) return null

  const label = target.kind === "staff" ? "Şifreyi sıfırla" : "Veli şifresini sıfırla"

  const submit = async () => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/auth/admin-reset-password", {
        method: "POST",
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(target),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) setTemporary(data.temporaryPassword)
      else setError(data.error || "Şifre sıfırlanamadı.")
    } catch {
      setError("Sunucuya ulaşılamadı. Tekrar deneyin.")
    } finally {
      setLoading(false)
    }
  }

  const change = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setTemporary("")
      setError("")
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => change(true)}>
        <KeyRound className="mr-1 h-4 w-4" /> {label}
      </Button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>
              {temporary
                ? "Geçici şifreyi kişiye iletin. Bu pencere kapanınca bir daha gösterilmez."
                : `${name} için geçici bir şifre üretilecek ve eski şifre geçersiz olacak. Kimliğini doğruladığınız kişiye verin.`}
            </DialogDescription>
          </DialogHeader>
          {temporary ? (
            <p className="select-all rounded-lg bg-gray-100 p-4 text-center font-mono text-xl text-gray-900">
              {temporary}
            </p>
          ) : null}
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => change(false)}>
              {temporary ? "Kapat" : "Vazgeç"}
            </Button>
            {temporary ? null : (
              <Button type="button" onClick={() => void submit()} disabled={loading}>
                {loading ? "Sıfırlanıyor..." : "Sıfırla"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
