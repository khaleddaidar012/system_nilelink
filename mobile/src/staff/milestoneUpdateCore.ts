/**
 * MOB-032 — Update Milestone & Customer Notification Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Validates milestone update drafts against service lock order, UCR requirements,
 *   super_admin reopen rules, and separate `customerNote` vs `internalNote` fields.
 * - Prevents double-saves via an in-flight mutex and generates a stable per-intent
 *   `Idempotency-Key` so app-resume / reconnect retries deduplicate to strictly ONE event.
 * - Handles `409 Conflict` cleanly without overwriting a colleague's edit and without
 *   emitting any success notification, offering an explicit `Reload Latest Version` path.
 * - Guarantees failed saves (`409` / `403` / `500` / offline) NEVER emit a success alert.
 */

import { NileLinkApiError } from "../services/apiContract"
import type { StaffCapabilities } from "./teamOverviewCore"
import {
  validateDirectStageExecutionGuard,
  type TeamRequestDetailBundle,
  type TeamStageStatus,
} from "./teamRequestsCore"

export interface MilestoneUpdateDraft {
  serviceId: string
  stageKey: string
  nextStatus: TeamStageStatus
  expectedRevision: number
  /** Customer-facing note included in customer tracking & notification */
  customerNote: string
  /** Strictly internal team note — NEVER sent to customer or shown on customer portal */
  internalNote: string
  /** Stable per-save-intent key reused on resume/retry to prevent duplicate events */
  idempotencyKey: string
}

export type MilestoneDraftValidationResult =
  | { valid: true }
  | {
      valid: false
      code:
        | "forbidden"
        | "request_not_processing"
        | "service_not_found"
        | "service_locked"
        | "stage_not_found"
        | "prior_stage_incomplete"
        | "ucr_required"
        | "reopen_requires_admin"
        | "correction_note_required"
        | "note_too_long"
      messageAr: string
      messageEn: string
    }

export type MilestoneSaveOutcome =
  | {
      status: "saved"
      replayed: boolean
      eventId: string | null
      newRevision: number | null
      emittedEvent: boolean
    }
  | {
      status: "ignored_in_flight"
    }
  | {
      status: "validation_failed"
      code: string
      messageAr: string
      messageEn: string
    }
  | {
      status: "conflict"
      currentRevision: number | null
      messageAr: string
      messageEn: string
    }
  | {
      status: "error"
      code: string
      messageAr: string
      messageEn: string
    }

function fnv1aHex(input: string): string {
  let h = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, "0")
}

/**
 * Generates a stable deterministic `Idempotency-Key` bound to user, request, service,
 * stage, target status, revision, and intent nonce (8..160 chars).
 */
export function buildMilestoneIdempotencyKey(params: {
  userId: string
  requestId: string
  serviceId: string
  stageKey: string
  nextStatus: TeamStageStatus
  expectedRevision: number
  intentNonce?: string
}): string {
  const canonical = [
    params.userId.trim() || "staff",
    params.requestId.trim(),
    params.serviceId.trim(),
    params.stageKey.trim(),
    params.nextStatus,
    String(params.expectedRevision),
    params.intentNonce?.trim() || "v1",
  ].join("|")
  return `mob32_${fnv1aHex(canonical)}_${fnv1aHex(canonical.split("").reverse().join(""))}`
}

export function validateMilestoneUpdateDraft(params: {
  bundle: TeamRequestDetailBundle
  capabilities: StaffCapabilities
  draft: MilestoneUpdateDraft
}): MilestoneDraftValidationResult {
  const { bundle, capabilities, draft } = params

  const guard = validateDirectStageExecutionGuard({
    bundle,
    capabilities,
    serviceId: draft.serviceId,
    stageKey: draft.stageKey,
    nextStatus: draft.nextStatus,
  })
  if (!guard.allowed) {
    return {
      valid: false,
      code: guard.code,
      messageAr: guard.reasonAr,
      messageEn: guard.reasonEn,
    }
  }

  const customerTrimmed = draft.customerNote.trim()
  const internalTrimmed = draft.internalNote.trim()
  if (customerTrimmed.length > 1000 || internalTrimmed.length > 1000) {
    return {
      valid: false,
      code: "note_too_long",
      messageAr: "الحد الأقصى للملاحظة هو 1000 حرف.",
      messageEn: "Notes must be 1000 characters or fewer.",
    }
  }

  const svc = bundle.orderedTrackingServices.find((s) => s.id === draft.serviceId)
  const stage = svc?.stages.find((st) => st.stageKey === draft.stageKey)
  const isReopening = stage?.status === "completed" && draft.nextStatus !== "completed"
  if (isReopening && !customerTrimmed && !internalTrimmed) {
    return {
      valid: false,
      code: "correction_note_required",
      messageAr: "يجب كتابة سبب التصحيح (داخلي أو للعميل) عند إعادة فتح مرحلة مكتملة.",
      messageEn: "A correction note (internal or customer-facing) is required to reopen a completed stage.",
    }
  }

  return { valid: true }
}

/**
 * Coordinates milestone saves with double-submit protection, post-save tracking refresh,
 * single-event emission deduplication, and explicit 409 conflict handling.
 */
export class MilestoneSaveCoordinator {
  private inFlight = false
  private readonly emittedEventIds = new Set<string>()

  isInFlight(): boolean {
    return this.inFlight
  }

  hasEmittedEvent(eventId: string): boolean {
    return this.emittedEventIds.has(eventId)
  }

  async submit(params: {
    bundle: TeamRequestDetailBundle
    capabilities: StaffCapabilities
    draft: MilestoneUpdateDraft
    saveStage: (draft: MilestoneUpdateDraft) => Promise<{
      success?: boolean
      changed?: boolean
      replayed?: boolean
      eventId?: string | null
      revision?: number
    }>
    refetchTracking: () => Promise<void>
    onSingleSuccessEvent?: (eventId: string, replayed: boolean) => void
  }): Promise<MilestoneSaveOutcome> {
    if (this.inFlight) {
      return { status: "ignored_in_flight" }
    }

    const validation = validateMilestoneUpdateDraft({
      bundle: params.bundle,
      capabilities: params.capabilities,
      draft: params.draft,
    })
    if (!validation.valid) {
      return {
        status: "validation_failed",
        code: validation.code,
        messageAr: validation.messageAr,
        messageEn: validation.messageEn,
      }
    }

    this.inFlight = true
    try {
      const res = await params.saveStage(params.draft)
      if (!res || res.success === false) {
        return {
          status: "error",
          code: "save_failed",
          messageAr: "تعذر حفظ تحديث المرحلة. لم يتم إرسال أي إشعار للعميل.",
          messageEn: "Could not save milestone update. No customer notification was sent.",
        }
      }

      // Mandatory MOB-032 rule: re-read tracking from server AFTER successful save
      await params.refetchTracking()

      const eventId =
        typeof res.eventId === "string" && res.eventId.trim()
          ? res.eventId.trim()
          : params.draft.idempotencyKey
      const alreadyEmitted = this.emittedEventIds.has(eventId)
      if (!alreadyEmitted) {
        this.emittedEventIds.add(eventId)
        params.onSingleSuccessEvent?.(eventId, Boolean(res.replayed))
      }

      return {
        status: "saved",
        replayed: Boolean(res.replayed),
        eventId,
        newRevision: typeof res.revision === "number" ? res.revision : null,
        emittedEvent: !alreadyEmitted,
      }
    } catch (err) {
      if (err instanceof NileLinkApiError) {
        if (err.code === "conflict" || err.httpStatus === 409) {
          return {
            status: "conflict",
            currentRevision: null,
            messageAr:
              "تغيّرت بيانات هذه الخدمة بواسطة زميل آخر قبل حفظك (409). لم يتم استبدال تعديله — اضغط «جلب أحدث نسخة» للمراجعة.",
            messageEn:
              "This service was updated by a colleague before your save (409). Their update was preserved — tap Reload Latest Version.",
          }
        }
        return {
          status: "error",
          code: err.code,
          messageAr:
            err.serverMessage ||
            "تعذر حفظ المرحلة على الخادم. لم يتم إنشاء تنبيه نجاح.",
          messageEn:
            err.serverMessage ||
            "Server rejected milestone update. No success notification was created.",
        }
      }
      return {
        status: "error",
        code: "network_error",
        messageAr: "تعذر الاتصال بالخادم — لم يتم حفظ المرحلة أو إرسال تنبيه.",
        messageEn: "Network error — milestone was not saved and no notification was sent.",
      }
    } finally {
      this.inFlight = false
    }
  }
}
