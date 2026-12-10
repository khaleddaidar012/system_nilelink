# Task 06 — Add Signature to Outbound Product Email

**Status:** complete

**Priority:** high

**Dependencies:** [05 — Company signature](./05-company-email-signature.md)

## Objective

Ensure customer-facing email sent by the application includes the official company signature once.

## Scope

- Centralize signature composition in the shared outbound email rendering path.
- Cover system notifications and transactional messages, invoices/statements, quotations, service-request updates, and messages composed or replied to by staff where the product sends the email.
- Select Arabic or English signature from the message locale, not from sender-machine preferences.
- Preserve existing message content, attachments, threading, and reply-to behavior.
- Detect already-rendered signatures and quoted replies so retries, forwarded content, or multi-step templates do not append duplicate signatures.
- Provide a documented path for an operator to configure/replace approved company contact details and logo URL without changing each email template.

## Acceptance Criteria

- Each supported outbound email has one signature at the end of the new message body and before any quoted thread content.
- Both HTML and plain-text email include a usable signature.
- Existing PDFs and other attachments are unaffected; the signature itself is not sent as a separate attachment.
- Email provider retries do not duplicate the body or signature.
- Automated and staff-sent emails retain the correct customer language and sender identity.

## Implementation Notes

- Centralized signature composition in `lib/email/send.ts`, so Resend and SMTP receive the same branded HTML and plain-text body while attachments, reply-to, and idempotency keys pass through unchanged.
- Arabic/English selection comes from `SendEmailOptions.locale`; English content defaults to English. Arabic financial statements explicitly select Arabic. Staff mailbox compose/replies use the locale of their mailbox page and the same signature template.
- A stable `data-nilelink-signature="v1"` marker plus legacy WhatsApp link detection makes composition idempotent if an already signed body is passed again. HTML and plain text are checked separately. The shared composer inserts before recognized quote blocks and original-message separators.
- Operators can replace signature details centrally with `EMAIL_SIGNATURE_WEBSITE_URL`, `EMAIL_SIGNATURE_EMAIL`, `EMAIL_SIGNATURE_WHATSAPP_URL`, `EMAIL_SIGNATURE_WHATSAPP_LABEL`, `EMAIL_SIGNATURE_LOGO_AR_URL`, `EMAIL_SIGNATURE_LOGO_EN_URL`, `EMAIL_SIGNATURE_QUOTE_AR_URL`, and `EMAIL_SIGNATURE_QUOTE_EN_URL`. URLs must use HTTPS; absent or invalid URLs use the approved defaults. Details are not duplicated across individual templates.
- Removed the old contact block from the Arabic statement footer so the standardized signature is the single contact footer. PDF attachments are still passed through unchanged.
- Outbound signature integration is complete. Gmail, Outlook, Apple Mail, quote-thread, and provider delivery verification is tracked in [Task 10](./10-validation-and-release.md).
