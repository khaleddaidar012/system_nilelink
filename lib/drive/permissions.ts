import {isReadOnlyDesigner} from '../auth/staff-categories'
export const DRIVE_PERMISSIONS = ['access','view','upload','download','preview','create_folder','rename','move','copy','share','delete','restore','manage_permissions','view_storage','view_audit_logs','manage_storage','permanent_delete','admin'] as const
export type DrivePermission = typeof DRIVE_PERMISSIONS[number]
export type DriveGrants = Partial<Record<DrivePermission, boolean>>
export type DriveUser = {role?: string; status?: string; staffPermissions?: {drive?: DriveGrants; staffCategory?: unknown; readOnly?: unknown}}
export function canDrive(user: DriveUser | null | undefined, permission: DrivePermission): boolean {
  if (!user || user.status && user.status !== 'active' || !['staff','super_admin'].includes(user.role || '')) return false
  if (isReadOnlyDesigner(user)) return false
  if (user.role === 'super_admin') return true
  const grants = user.staffPermissions?.drive
  return grants?.access === true && (grants.admin === true || grants[permission] === true)
}
