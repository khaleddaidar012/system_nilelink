# Google Play App Access — Reviewer Verification Guide (`GP09`)

> **Important Security Notice:** Do NOT commit live passwords to Git. Paste the actual credentials for the isolated review accounts below from the NileLink Release Vault into **Play Console -> App Content -> App Access -> Add instructions** at submission time. These accounts belong to isolated demo companies (`Review Co A`) and are reset after each review cycle without altering production customer data or disabling real OTP/verification for real users.

## 1. Public Guest Flows (No Sign-In Required)
1. Launch **NileLink Logistics**.
2. Swipe or tap **Skip** on the 3-slide welcome onboarding (appears once on first install).
3. On **Guest Home**:
   - Tap **Services** to browse Sea Freight, Air Freight, Land Freight, Customs Clearance, and Warehousing details.
   - Tap **Track Shipment** and enter sample public tracking code `NL20260001-1` to inspect sanitized milestone tracking (no login required).
   - Tap **Request Quick Quote** to test the guest quote request form (validation + duplicate-protection).

## 2. Verified Customer Portal Flow (Isolated Demo Account — No Personal Phone / No Rotating OTP)
- **Role:** Company Admin (`customer_admin`) on isolated demo company **Delta Trade Exports (Review Sandbox)**
- **Email:** `play.review.customer@nilelinklogistics.com` *(provisioned in isolated review environment)*
- **Password:** `[INSERT FROM RELEASE VAULT AT SUBMISSION — NEVER COMMITTED IN REPO]`
- **Sign-In Notes:** Review account has pre-verified email/WhatsApp flags and deterministic password login enabled strictly for this isolated review account so reviewers can test from any clean device without an employee phone or personal SMS/WhatsApp OTP. Real customer registrations continue enforcing full OTP verification.
- **Steps to Verify:**
  1. Tap **Sign In** from Guest Home and sign in with the Customer demo credentials.
  2. Dismiss or allow the optional **Notifications** permission primer (denying it still keeps the in-app Notifications inbox functional).
  3. Inspect **Home** KPIs, open **Requests** -> view multi-service timeline -> test **New Request** 2-step flow.
  4. Open **Quotes** -> inspect itemized EGP/USD pricing -> test Accept/Decline confirmation dialog.
  5. Open **Invoices** -> inspect partially-paid invoice breakdown and PDF statement preview.
  6. Open **Documents** -> tap **Upload** -> test **Camera** permission primer (or deny Camera and use the **File Picker** fallback without broad gallery permissions).
  7. Open **Messages** -> open a shipment thread and send a test message.
  8. Open **Account -> Settings -> Privacy Policy** and **Delete Account** to verify the in-app deletion workflow (plus public web deletion at `https://nilelinklogistics.com/en/delete-account`).

## 3. Operations Staff Flow (Isolated Review Staff Account)
- **Role:** Operations Staff (`staff`, non-admin, scoped to review sandbox company)
- **Email:** `play.review.staff@nilelinklogistics.com` *(provisioned in isolated review environment)*
- **Password:** `[INSERT FROM RELEASE VAULT AT SUBMISSION — NEVER COMMITTED IN REPO]`
- **Steps to Verify:**
  1. Sign out of the Customer account and sign in with the Operations Staff credentials.
  2. Confirm automatic routing to **Team Overview** (separate workspace from Customer Portal).
  3. Open **Requests** -> open a shipment -> test **Update Milestone** (separated Customer Note vs Internal Team Note).
  4. Open **Documents** -> inspect pending customer document review queue.
  5. Open **Create Quote** -> confirm draft vs publish pricing validation.
  6. Verify that **Accounting** is restricted to authorized finance staff only (inaccessible to non-finance accounts).

## 4. Support Contact for Reviewers
- **Email:** `support@nilelinklogistics.com`
- **Public Privacy Policy:** `https://nilelinklogistics.com/en/privacy`
- **Public Account Deletion Portal:** `https://nilelinklogistics.com/en/delete-account`
