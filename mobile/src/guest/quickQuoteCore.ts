/**
 * MOB-009 — Guest Quick Quote & Safe Registration Prefill Core.
 *
 * Strictly adheres to the live website contract (`POST /api/quick-quote`,
 * `types/quick-quote.ts`, `lib/public/quick-quote.ts`, `lib/quotation-invitations/external.ts`):
 * - Uses RFC 4122 UUID v4 `Idempotency-Key` preserved across retries of the identical payload
 *   so retrying after a network drop creates EXACTLY ONE external quotation in staff dashboard.
 * - Automatically mints a fresh UUID v4 if the user edits fields after a prior attempt.
 * - Emits strictly validated payload fields (`from`, `to`, `shipmentType`, `phone`, optional
 *   `fullName`, `email`, `cargo`) matching `quickQuoteSchema.strict()`.
 * - Produces a sanitized registration prefill carrying ONLY allowed public inputs — NEVER
 *   carrying quotation IDs, attempt UUIDs, invitation tokens, or another visitor's quote.
 */

import { normalizeResetPhoneInput } from "../auth/passwordResetCore"
import {
  getServiceByKey,
  resolveQuoteServiceHandoff,
  type PortalRequestServiceKey,
  type PublishedServiceItem,
} from "./servicesCatalogCore"

export const UUID_V4_REGEX =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

export interface GuestQuickQuoteFormInput {
  serviceKey: PortalRequestServiceKey | null
  from: string
  to: string
  dialCode: string
  rawPhone: string
  fullName: string
  email: string
  cargo: string
}

/** Exact strict contract accepted by `POST /api/quick-quote` (`quickQuoteSchema.strict()`). */
export interface QuickQuoteApiPayload {
  from: string
  to: string
  shipmentType: string
  phone: string
  fullName?: string
  email?: string
  cargo?: string
}

export type QuickQuoteFieldErrorKey =
  | "serviceKey"
  | "from"
  | "to"
  | "phone"
  | "email"
  | "fullName"
  | "cargo"

export interface QuickQuoteValidationResult {
  valid: boolean
  errors: Partial<Record<QuickQuoteFieldErrorKey, string>>
  payload: QuickQuoteApiPayload | null
  normalizedPhone: string
  service: PublishedServiceItem | null
}

export interface GuestRegistrationPrefill {
  firstName: string
  lastName: string
  email: string
  dialCode: string
  localPhone: string
  e164Phone: string
  selectedServiceKey: PortalRequestServiceKey | null
}

/** Generates a compliant RFC 4122 UUID v4 matching `lib/public/quick-quote.ts`. */
export function generateQuickQuoteUuidV4(): string {
  const bytes = new Uint8Array(16)
  const webCrypto = (globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } })
    .crypto
  if (webCrypto?.getRandomValues) {
    webCrypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40 // Version 4
  bytes[8] = (bytes[8]! & 0x3f) | 0x80 // Variant 10xx

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

export function formatShipmentTypeForQuote(service: PublishedServiceItem): string {
  return `${service.en.title} (${service.serviceKey})`
}

export function validateGuestQuickQuoteForm(
  input: GuestQuickQuoteFormInput,
  catalog?: readonly PublishedServiceItem[],
): QuickQuoteValidationResult {
  const errors: Partial<Record<QuickQuoteFieldErrorKey, string>> = {}

  const handoff = resolveQuoteServiceHandoff(input.serviceKey, catalog)
  if (!handoff.allowed || !handoff.service) {
    errors.serviceKey = handoff.reason ?? "invalid_service_key"
  }

  const from = input.from.trim()
  const to = input.to.trim()
  const fullName = input.fullName.trim()
  const email = input.email.trim().toLowerCase()
  const cargo = input.cargo.trim()

  if (!from || from.length > 200) {
    errors.from = "from_required"
  }
  if (!to || to.length > 200) {
    errors.to = "to_required"
  }

  const phoneNorm = normalizeResetPhoneInput({
    dialCode: input.dialCode,
    rawPhone: input.rawPhone,
  })
  if (!phoneNorm.isValid || phoneNorm.e164.length < 7 || phoneNorm.e164.length > 30) {
    errors.phone = "phone_invalid"
  }

  if (email && (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    errors.email = "email_invalid"
  }

  if (fullName.length > 120) {
    errors.fullName = "name_too_long"
  }

  if (cargo.length > 1000) {
    errors.cargo = "cargo_too_long"
  }

  if (Object.keys(errors).length > 0 || !handoff.service) {
    return {
      valid: false,
      errors,
      payload: null,
      normalizedPhone: phoneNorm.e164,
      service: handoff.service,
    }
  }

  // Strictly emit ONLY the fields accepted by `quickQuoteSchema.strict()`
  const payload: QuickQuoteApiPayload = {
    from,
    to,
    shipmentType: formatShipmentTypeForQuote(handoff.service),
    phone: phoneNorm.e164,
    ...(fullName ? { fullName } : {}),
    ...(email ? { email } : {}),
    ...(cargo ? { cargo } : {}),
  }

  return {
    valid: true,
    errors: {},
    payload,
    normalizedPhone: phoneNorm.e164,
    service: handoff.service,
  }
}

/**
 * Tracks the active quick-quote submission UUID v4:
 * - Same exact payload on retry -> returns the EXACT SAME UUID v4 (server deduplicates!).
 * - Edited payload -> mints a fresh UUID v4 cleanly (prevents stale 409 conflict).
 */
export class QuickQuoteAttemptTracker {
  private lastSignature: string | null = null
  private lastUuid: string | null = null
  private readonly uuidFactory: () => string

  constructor(uuidFactory: () => string = generateQuickQuoteUuidV4) {
    this.uuidFactory = uuidFactory
  }

  getIdempotencyKeyForPayload(payload: QuickQuoteApiPayload): string {
    const signature = JSON.stringify({
      from: payload.from,
      to: payload.to,
      shipmentType: payload.shipmentType,
      phone: payload.phone,
      fullName: payload.fullName ?? "",
      email: payload.email ?? "",
      cargo: payload.cargo ?? "",
    })
    if (this.lastSignature === signature && this.lastUuid) {
      return this.lastUuid
    }
    const fresh = this.uuidFactory()
    this.lastSignature = signature
    this.lastUuid = fresh
    return fresh
  }

  reset(): void {
    this.lastSignature = null
    this.lastUuid = null
  }
}

/**
 * Builds the sanitized Registration Step 1 prefill from the visitor's own submitted form.
 * Strictly carries ONLY allowed public personal/contact fields + valid serviceKey.
 * NEVER attaches external quotation IDs, attempt UUIDs, or unverified invitation links.
 */
export function buildSafeRegistrationPrefill(
  input: GuestQuickQuoteFormInput,
): GuestRegistrationPrefill {
  const parts = input.fullName.trim().split(/\s+/).filter(Boolean)
  const firstName = parts[0] ?? ""
  const lastName = parts.slice(1).join(" ")
  const phoneNorm = normalizeResetPhoneInput({
    dialCode: input.dialCode,
    rawPhone: input.rawPhone,
  })
  const validService = input.serviceKey ? getServiceByKey(input.serviceKey) : null
  const email = input.email.trim().toLowerCase()

  return {
    firstName,
    lastName,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "",
    dialCode: phoneNorm.dialCode,
    localPhone: phoneNorm.localNumber,
    e164Phone: phoneNorm.isValid ? phoneNorm.e164 : "",
    selectedServiceKey: validService?.available ? validService.serviceKey : null,
  }
}
