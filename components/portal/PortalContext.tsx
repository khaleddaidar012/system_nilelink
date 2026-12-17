"use client"

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react"
import { useRouter } from "@/navigation"
import { useLiveUpdates, type LiveStatus } from "@/hooks/useLiveUpdates"

export interface PortalUser {
  id: string
  email: string
  username?: string
  role: "customer" | "customer_admin" | "staff" | "super_admin"
  firstName: string
  lastName: string
  phone?: string
  avatarUrl?: string
  hasCompletedOnboarding?: boolean
  emailVerified: boolean
  whatsappVerified?: boolean
  isSubAccount?: boolean
  verifiedByCompany?: boolean
}

export interface PortalCustomer {
  id: string
  customerCode?: string
  companyName: string
  commercialRegisterNumber: string
  taxCardNumber: string
  accountStatus: "active" | "warning" | "inactive" | "under_review" | "unverified"
  statusReason?: string
  contactPhone: string
  contactEmail: string
  industry?: string
  country: string
  city?: string
  address?: string
}

export interface DocumentStats {
  totalDocs: number
  approvedDocs: number
  expiringDocs: number
  expiredDocs: number
  pendingDocs: number
  maxAllowed: number
}

interface PortalContextValue {
  user: PortalUser | null
  customer: PortalCustomer | null
  documentStats: DocumentStats | null
  unreadCount: number
  liveStatus: LiveStatus
  setUnreadCount: (count: number) => void
  loading: boolean
  isLoggingOut: boolean
  refreshData: () => Promise<void>
  logout: () => Promise<void>
}

const PortalContext = createContext<PortalContextValue | undefined>(undefined)

export function PortalProvider({
  children,
  initialSession,
}: {
  children: React.ReactNode
  initialSession?: {
    userId: string
    email: string
    role: "customer" | "customer_admin" | "staff" | "super_admin"
    firstName: string
    lastName: string
    emailVerified?: boolean
    whatsappVerified?: boolean
  } | null
}) {
  const router = useRouter()
  const [user, setUser] = useState<PortalUser | null>(
    initialSession
      ? {
          id: initialSession.userId,
          email: initialSession.email,
          role: initialSession.role,
          firstName: initialSession.firstName,
          lastName: initialSession.lastName,
          emailVerified: !!initialSession.emailVerified,
          whatsappVerified: !!initialSession.whatsappVerified,
        }
      : null
  )
  const [customer, setCustomer] = useState<PortalCustomer | null>(null)
  const [documentStats, setDocumentStats] = useState<DocumentStats | null>(null)
  const [unreadCount, setUnreadCount] = useState<number>(0)
  const [loading, setLoading] = useState(true)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const refreshSequence = useRef(0)

  const refreshData = useCallback(async () => {
    const sequence = ++refreshSequence.current
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" })
      if (sequence !== refreshSequence.current) return
      if (!res.ok) {
        if (res.status === 401) {
          router.push("/login")
        }
        return
      }

      const data = await res.json()
      if (sequence !== refreshSequence.current) return
      if (data.authenticated) {
        setUser(data.user)
        setCustomer(data.customer)
        setDocumentStats(data.documentStats)
        setUnreadCount(data.unreadNotificationsCount || 0)

        // Enforce email verification: keep unverified accounts on verification screen
        if (data.user && !data.user.emailVerified) {
          if (typeof window !== "undefined" && !window.location.pathname.includes("/portal/verification")) {
            router.push("/portal/verification")
          }
        }
      } else {
        router.push("/login")
      }
    } catch {
      // Offline / error
    } finally {
      if (sequence === refreshSequence.current) setLoading(false)
    }
  }, [router])

  const logout = async () => {
    setIsLoggingOut(true)
    try {
      await fetch("/api/auth/logout", { method: "POST" })
    } catch {
      // ignore
    } finally {
      if (typeof window !== "undefined") {
        window.location.href = "/login"
      } else {
        router.push("/login")
      }
    }
  }

  const liveStatus = useLiveUpdates(!!customer && !isLoggingOut, () => { void refreshData() })

  useEffect(() => {
    refreshData()

    const handleFocus = () => {
      refreshData()
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshData()
      }
    }

    window.addEventListener("focus", handleFocus)
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      window.removeEventListener("focus", handleFocus)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [refreshData])

  return (
    <PortalContext.Provider
      value={{
        user,
        customer,
        documentStats,
        unreadCount,
        liveStatus,
        setUnreadCount,
        loading,
        isLoggingOut,
        refreshData,
        logout,
      }}
    >
      {children}
    </PortalContext.Provider>
  )
}

export function usePortal() {
  const context = useContext(PortalContext)
  if (!context) {
    throw new Error("usePortal must be used within a PortalProvider")
  }
  return context
}
