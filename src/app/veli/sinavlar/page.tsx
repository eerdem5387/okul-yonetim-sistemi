import { redirect } from "next/navigation"

/** Eski bağlantılar için: sınav sonuçları artık "Ödev ve sınav" ekranının Sınavlar sekmesinde. */
export default function VeliSinavlarPage() {
  redirect("/veli/odevler?sekme=sinav")
}
