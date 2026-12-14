export type StaffCategory = "operations" | "accounts" | "designer"

type PermissionBag = { staffCategory?: unknown; readOnly?: unknown; [key: string]: unknown }
type AccountLike = { role?: string; staffPermissions?: { staffCategory?: unknown; readOnly?: unknown; canMarkReadyForAccounts?: boolean } | null }

/** Permissions that only the Accounts team (and administrators) may ever hold. */
export const FINANCIAL_PERMISSION_KEYS = [
  "canAccessAccounts",
  "createInvoice",
  "editInvoice",
  "issueTaxInvoice",
  "viewCustomerStatements",
  "exportCustomerStatements",
  "sendFinancialDocuments",
  "canUseTieredPricing",
] as const

export const OPERATIONS_PRESET = {
  staffCategory: "operations" as const,
  readOnly: false,
  canSendAlerts: true,
  canReviewDocuments: true,
  canManageCustomers: false,
  canViewShipmentData: true,
  canMarkReadyForAccounts: true,
  canAccessAccounts: false,
  createInvoice: false,
  editInvoice: false,
  issueTaxInvoice: false,
  viewCustomerStatements: false,
  exportCustomerStatements: false,
  sendFinancialDocuments: false,
  canUseTieredPricing: false,
}

export const ACCOUNTS_PRESET = {
  staffCategory: "accounts" as const,
  readOnly: false,
  canSendAlerts: false,
  canReviewDocuments: false,
  canManageCustomers: false,
  canViewShipmentData: false,
  canMarkReadyForAccounts: false,
  canAccessAccounts: true,
  createInvoice: true,
  editInvoice: true,
  issueTaxInvoice: false,
  viewCustomerStatements: true,
  exportCustomerStatements: true,
  sendFinancialDocuments: false,
  canUseTieredPricing: false,
}

/**
 * UI/UX Designer (Read-Only) preset:
 * Full read visibility across every Admin screen, strictly zero write/create/edit/delete capability.
 */
export const DESIGNER_PRESET = {
  staffCategory: "designer" as const,
  readOnly: true,
  canSendAlerts: false,
  canReviewDocuments: true,
  canManageCustomers: true,
  canViewShipmentData: true,
  canMarkReadyForAccounts: true,
  canAccessAccounts: true,
  canManageBackups: true,
  createInvoice: false,
  editInvoice: false,
  issueTaxInvoice: false,
  viewCustomerStatements: true,
  exportCustomerStatements: false,
  sendFinancialDocuments: false,
  canUseTieredPricing: false,
}

/** Permission keys an administrator may edit for each category (UI and server share this list). */
export const OPERATIONS_EDITABLE_KEYS = [
  "canSendAlerts",
  "canReviewDocuments",
  "canManageCustomers",
  "canViewShipmentData",
  "canMarkReadyForAccounts",
] as const

export function normalizeStaffCategory(value: unknown): StaffCategory | undefined {
  return value === "operations" || value === "accounts" || value === "designer" ? value : undefined
}

export function isReadOnlyDesigner(account: AccountLike | null | undefined): boolean {
  if (!account?.staffPermissions) return false
  return (
    normalizeStaffCategory(account.staffPermissions.staffCategory) === "designer" ||
    account.staffPermissions.readOnly === true
  )
}

export function staffCategoryOf(account: AccountLike | null | undefined): StaffCategory | undefined {
  if (!account || (account.role !== "staff" && account.role !== "super_admin")) return undefined
  return normalizeStaffCategory(account.staffPermissions?.staffCategory)
}

/**
 * Enforces category boundaries. Operations accounts can never hold financial
 * permissions, and Designer accounts are always strictly read-only.
 */
export function sanitizeStaffPermissions<T extends object>(permissions: T): T {
  const bag = permissions as PermissionBag
  const category = normalizeStaffCategory(bag.staffCategory)
  if (category === "designer") {
    return { ...bag, ...DESIGNER_PRESET, canReplyExternalQuotes: false } as T
  }
  if (category !== "operations") return permissions
  const next: PermissionBag = { ...bag }
  for (const key of FINANCIAL_PERMISSION_KEYS) next[key] = false
  next.canMarkReadyForAccounts = bag.canMarkReadyForAccounts !== false
  return next as T
}

/** Administrators and operations staff may flag a shipment as ready for accounts (blocked for read-only designers). */
export function userCanMarkReadyForAccounts(account: AccountLike | null | undefined): boolean {
  if (!account) return false
  if (isReadOnlyDesigner(account)) return false
  if (account.role === "super_admin") return true
  if (account.role !== "staff") return false
  const permissions = account.staffPermissions
  if (!permissions) return false
  if (permissions.canMarkReadyForAccounts !== undefined) return permissions.canMarkReadyForAccounts === true
  return normalizeStaffCategory(permissions.staffCategory) === "operations"
}
