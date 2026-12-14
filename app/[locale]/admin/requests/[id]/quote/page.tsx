import { QuotationEditor } from "@/components/admin/quotes/QuotationEditor"

export default async function AdminGenerateQuotePage({ params }: { params: Promise<{ id: string }> }) {
  return <QuotationEditor id={(await params).id} />
}