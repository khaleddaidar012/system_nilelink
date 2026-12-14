"use client"

import { createContext, useContext } from "react"

export interface AdminNavPermissions {
  drive?: import("@/lib/drive/permissions").DriveGrants
  staffCategory?: "operations" | "accounts" | "designer"
  readOnly?: boolean
  canSendAlerts?: boolean
  canReviewDocuments?: boolean
  canManageCustomers?: boolean
  canReplyExternalQuotes?: boolean
  createInvoice?: boolean
  viewCustomerStatements?: boolean
  exportCustomerStatements?: boolean
  sendFinancialDocuments?: boolean
}

const AdminExperienceContext = createContext<{
  simple: boolean
  role: string
  canManageBackups: boolean
  canViewShipmentData: boolean
  canAccessAccounts: boolean
  canMarkReadyForAccounts: boolean
  permissions: AdminNavPermissions
}>({
  simple: false,
  role: "staff",
  canManageBackups: false,
  canViewShipmentData: false,
  canAccessAccounts: false,
  canMarkReadyForAccounts: false,
  permissions: {},
})

export function AdminExperienceProvider({
  simple,
  role = "staff",
  canManageBackups = false,
  canViewShipmentData = false,
  canAccessAccounts = false,
  canMarkReadyForAccounts = false,
  permissions = {},
  children,
}: {
  simple: boolean
  role?: string
  canManageBackups?: boolean
  canViewShipmentData?: boolean
  canAccessAccounts?: boolean
  canMarkReadyForAccounts?: boolean
  permissions?: AdminNavPermissions
  children: React.ReactNode
}) {
  return (
    <AdminExperienceContext.Provider
      value={{ simple, role, canManageBackups, canViewShipmentData, canAccessAccounts, canMarkReadyForAccounts, permissions }}
    >
      {children}
    </AdminExperienceContext.Provider>
  )
}

export function useSimpleAdminExperience() {
  return useContext(AdminExperienceContext).simple
}

export function useAdminRole() {
  return useContext(AdminExperienceContext).role
}

export function useCanManageAdminBackups() {
  return useContext(AdminExperienceContext).canManageBackups
}

export function useCanViewShipmentData() {
  return useContext(AdminExperienceContext).canViewShipmentData
}

export function useCanAccessAccounts() {
  return useContext(AdminExperienceContext).canAccessAccounts
}

export function useCanMarkReadyForAccounts() {
  return useContext(AdminExperienceContext).canMarkReadyForAccounts
}

export function useAdminNavPermissions() {
  return useContext(AdminExperienceContext).permissions
}
