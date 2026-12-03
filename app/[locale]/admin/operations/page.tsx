import { getDatabaseProvider } from "@/lib/db/provider"
import LegacyOperationsBoard from "@/components/admin/shipments/LegacyOperationsBoard"
import { OperationsBoard } from "@/components/admin/shipments/OperationsBoard"

export default function AdminOperationsPage() {
  return getDatabaseProvider() === "d1" ? <OperationsBoard /> : <LegacyOperationsBoard />
}
