import { Metadata } from "next"
import { VerificationFlow } from "@/components/portal/verification/VerificationFlow"

export const metadata: Metadata = {
  title: "Account Verification | NileLink Maritime & Logistics",
  description: "Verify your corporate email and WhatsApp phone number for NileLink Client Portal services",
}

export default function VerificationPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8">
      <VerificationFlow />
    </div>
  )
}
