"use client"

import { useMemo, useState } from "react"
import { Loader2, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ScopeStudent } from "./shared"

const norm = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")

/** Kağıdı eşleştirmek için aramalı öğrenci seçimi */
export function StudentPickerDialog({
  open,
  onOpenChange,
  students,
  loading,
  nameOnForm,
  currentId,
  busy,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  students: ScopeStudent[]
  loading: boolean
  nameOnForm: string | null
  currentId: string | null
  busy: boolean
  onPick: (student: ScopeStudent) => void
}) {
  const [q, setQ] = useState(nameOnForm ?? "")
  const list = useMemo(() => {
    const terms = norm(q).split(/\s+/).filter(Boolean)
    const filtered = terms.length
      ? students.filter((s) => {
          const hay = norm(`${s.firstName} ${s.lastName} ${s.grade}`)
          return terms.every((t) => hay.includes(t))
        })
      : students
    return filtered.slice(0, 60)
  }, [q, students])

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent closeOnEscape={!busy}>
        <DialogHeader className="pr-10">
          <DialogTitle>Öğrenciyle eşleştir</DialogTitle>
          <DialogDescription>
            Formdaki ad: <strong>{nameOnForm || "okunamadı"}</strong>
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input autoFocus className="pl-9" placeholder="Ad, soyad ya da sınıf ara" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Öğrenci ara" />
        </div>
        <div className="mt-3 max-h-[50dvh] overflow-y-auto rounded-lg border">
          {loading ? (
            <div className="flex justify-center p-6">
              <Loader2 className="h-5 w-5 animate-spin text-purple-600" />
            </div>
          ) : list.length === 0 ? (
            <p className="p-4 text-center text-sm text-gray-500">
              Eşleşen öğrenci yok.{" "}
              {q && (
                <button type="button" className="text-purple-700 underline" onClick={() => setQ("")}>
                  Aramayı temizle
                </button>
              )}
            </p>
          ) : (
            <ul className="divide-y">
              {list.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onPick(s)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-purple-50 disabled:opacity-50",
                      s.id === currentId && "bg-purple-50"
                    )}
                  >
                    <span className="font-medium text-gray-900">
                      {s.firstName} {s.lastName}
                    </span>
                    <span className="shrink-0 text-xs text-gray-500">{s.grade}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {busy && (
          <p className="mt-2 flex items-center gap-2 text-sm text-gray-600">
            <Loader2 className="h-4 w-4 animate-spin" /> Eşleştiriliyor ve puanlanıyor…
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
