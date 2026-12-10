"use client"

import type { ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

/** Özet bilgili onay penceresi (tarayıcının confirm() kutusu yerine) */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  tone = "primary",
  busy,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  children?: ReactNode
  confirmLabel: string
  tone?: "primary" | "danger"
  busy?: boolean
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent closeOnEscape={!busy}>
        <DialogHeader className="pr-10">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Vazgeç
          </Button>
          <Button
            onClick={onConfirm}
            disabled={busy}
            className={
              tone === "danger"
                ? "bg-none bg-red-600 hover:bg-red-700"
                : "bg-none bg-purple-600 hover:bg-purple-700"
            }
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Onay penceresinde kullanılan küçük istatistik kutusu */
export function StatBox({ label, value, tone = "gray" }: { label: string; value: ReactNode; tone?: "gray" | "green" | "red" | "purple" }) {
  const tones = {
    gray: "bg-gray-50 text-gray-900",
    green: "bg-green-50 text-green-800",
    red: "bg-red-50 text-red-800",
    purple: "bg-purple-50 text-purple-800",
  }
  return (
    <div className={`rounded-lg p-3 ${tones[tone]}`}>
      <div className="text-xl font-bold">{value}</div>
      <div className="text-xs opacity-80">{label}</div>
    </div>
  )
}
