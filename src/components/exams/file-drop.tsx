"use client"

import { useRef, useState } from "react"
import { Loader2, UploadCloud } from "lucide-react"
import { cn } from "@/lib/utils"

/** Sürükle-bırak ya da tıklayarak tek dosya seçme alanı */
export function FileDrop({
  accept,
  title,
  hint,
  disabled,
  busy,
  onFile,
  className,
}: {
  accept: string
  title: string
  hint?: string
  disabled?: boolean
  busy?: boolean
  onFile: (file: File) => void
  className?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const off = disabled || busy

  return (
    <div
      role="button"
      tabIndex={off ? -1 : 0}
      aria-disabled={off}
      onClick={() => !off && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (!off && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault()
          inputRef.current?.click()
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (!off) setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (off) return
        const f = e.dataTransfer.files?.[0]
        if (f) onFile(f)
      }}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition",
        off ? "cursor-not-allowed border-gray-200 bg-gray-50 opacity-70" : "cursor-pointer border-purple-200 bg-purple-50/40 hover:border-purple-400",
        over && "border-purple-500 bg-purple-50",
        className
      )}
    >
      {busy ? (
        <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
      ) : (
        <UploadCloud className="h-8 w-8 text-purple-500" />
      )}
      <p className="text-sm font-medium text-gray-800">{busy ? "İşleniyor…" : title}</p>
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        disabled={off}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ""
        }}
      />
    </div>
  )
}
