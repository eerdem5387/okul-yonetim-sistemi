"use client"

import { useState, type ComponentProps } from "react"
import { Input } from "@/components/ui/input"
import { ondalikOku } from "@/lib/optik-baski/ondalik"

type Props = Omit<ComponentProps<typeof Input>, "type" | "value" | "onChange"> & { value: number; onDeger: (n: number) => void }

/**
 * Ondalık sayı kutusu. Nokta ve virgül aynı kabul edilir, değer hep noktayla gösterilir.
 * type="number" kullanılmaz: tarayıcı diline göre virgül gösterir ve "-" yazılınca değeri 0'a çevirir.
 */
export function OndalikKutu({ value, onDeger, ...rest }: Props) {
  // Yalnızca yazılırken tutulur; kutudan çıkınca kayıtlı değer gösterilir
  const [taslak, setTaslak] = useState<string | null>(null)
  const hatali = taslak !== null && taslak !== "" && taslak !== "-" && ondalikOku(taslak) === null
  return (
    <Input
      {...rest}
      type="text"
      inputMode="text"
      aria-invalid={hatali || undefined}
      value={taslak ?? String(value)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setTaslak(e.target.value)
        const n = ondalikOku(e.target.value)
        if (n !== null) onDeger(n)
      }}
      onBlur={() => setTaslak(null)}
    />
  )
}
