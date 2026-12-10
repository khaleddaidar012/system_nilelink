# Task 05 — Company Email Signature Template

**Status:** complete

**Priority:** high

**Dependencies:** [01 — Theme foundation](./01-theme-audit-and-foundation.md)

## Objective

Create the official Nile Link company signature from the brand direction in the design PDF.

## Scope

- Build one shared signature for the team; do not insert a personal name, employee title, or social profile.
- Provide Arabic and English variants using the approved locale, with company name, approved contact links, website, and the brand message/CTA described in the PDF.
- Use an email-safe HTML layout: table-based structure, inline styles, system fonts, absolute HTTPS links, useful alt text, and a plain-text equivalent. Do not depend on JavaScript, CSS classes, remote fonts, or SVG rendering.
- Use the approved horizontal logo asset with a clear fallback if an email client blocks images. Confirm the asset URL is stable and HTTPS.
- Keep layout compact, readable on mobile, and resilient to Gmail, Outlook desktop/web, and Apple Mail.
- Treat the signature as message content; do not attach the design PDF to customer emails.

## Acceptance Criteria

- Arabic and English templates are approved and contain no employee-specific fields.
- Links, logo fallback, text direction, wrapping, and mobile width work in supported email clients.
- Contact information matches the approved company profile and is not duplicated in one signature.
- Template includes plain-text fallback and accessible link labels.

## Implementation Notes

- Added a reusable Arabic/English company signature template at `lib/email/templates/company-signature.ts` with a plain-text equivalent, company-only details, WhatsApp/email/website links, and locale-correct quote links.
- Replaced the mailbox's personal employee signature with the shared company signature. The compose preview uses the same generated HTML as the sent message.
- Mailbox compose and quick replies include the company signature by default; staff can remove it per message.
- The repository had horizontal light-background lockups only as SVG, so created hosted PNG derivatives for both locales at `public/brand/nilelink/logos/lockup-en-on-light.png` and `public/brand/nilelink/logos/lockup-ar-on-light.png`. The email template references their stable HTTPS production URLs and includes descriptive alt text.
- The signature uses the approved WhatsApp number `0100 001 8549` (`https://wa.me/201000018549`) and the actual localized website route `/[locale]/request-quote`.
- The address and registration number are omitted because the design leaves them unconfirmed. No employee name, title, or social profile is included.
- Company signature implementation is complete. Gmail, Outlook desktop/web, Apple Mail, and blocked-image rendering validation is tracked in [Task 10](./10-validation-and-release.md).
