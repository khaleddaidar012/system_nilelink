import type { Actor, Data } from "../workflows/runtime"
import { isReadOnlyDesigner } from "../auth/staff-categories"
export function canOperateRequest(actor: Actor, request: Data): boolean {
  if (isReadOnlyDesigner(actor.user)) return false
  return actor.user.role === "super_admin" || (actor.user.role === "staff" && (!request.assignedStaffId || request.assignedStaffId === actor.user._id))
}
