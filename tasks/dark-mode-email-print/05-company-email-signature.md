# Task 05 — Company Email Signature Template

**Status:** pending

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
