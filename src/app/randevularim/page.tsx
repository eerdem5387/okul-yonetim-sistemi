import { GORUNUMLER } from "@/lib/randevularim/rules"
import RandevularimView from "./RandevularimView"

/** `?sekme=bekleyen`: bildirimden gelen kişi ilgili listeyle karşılaşır */
export default async function RandevularimPage({ searchParams }: { searchParams: Promise<{ sekme?: string }> }) {
  const { sekme } = await searchParams
  return <RandevularimView initial={GORUNUMLER.find((g) => g === sekme)} />
}
