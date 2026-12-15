"use client"
import { useLocale } from "next-intl"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { ChatWorkspace } from "@/components/chat/ChatWorkspace"

export default function ChatPage() {
  const ar = useLocale() === "ar"
  return (
    <div className="flex flex-col">
      <PortalHeader
        title={ar ? "المحادثات" : "Messages"}
        subtitle={ar ? "اجمع كل محادثاتك مع فريق نايل لينك لوجستكس في مكان واحد" : "Keep every conversation with the NileLink Logistics team together"}
      />
      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] p-3 sm:p-5">
        <ChatWorkspace portal />
      </div>
    </div>
  )
}
