"use client"

import { useParams } from "next/navigation"
import { ShipmentDetailWorkspace } from "@/components/admin/shipments/ShipmentDetailWorkspace"

export default function AdminShipmentDetailPage() {
  const params = useParams()
  const id = String(params?.id || "")
  return <ShipmentDetailWorkspace shipmentId={id} mode="detail" />
}
