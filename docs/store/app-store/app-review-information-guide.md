# Apple App Store Connect — App Review Information & Demo Guide (`AS03`, `AS04`, `AS10`)

> **Important Security Notice:** Paste actual demo account passwords ONLY inside **App Store Connect -> App Review Information -> Sign-In Information & Notes** from the NileLink Release Vault at submission time. Never commit real credentials into source control. All review accounts belong to isolated fictitious demo companies (`Delta Trade Exports — Review Sandbox`) and never touch real customer data or weaken OTP verification for production accounts.

## 1. Public Guest Experience (No Sign-In Required)
1. Launch **NileLink Logistics** (works on iPhone & iPad, Arabic RTL and English LTR, Light & Dark modes).
2. Swipe through or tap **Skip** on the 3-slide welcome onboarding.
3. On **Guest Home**:
   - Browse freight services (**Sea Freight**, **Air Freight**, **Land Freight**, **Customs Clearance**, **Warehousing**).
   - Tap **Track Shipment** and enter reference `NL20260001-1` to verify sanitized public milestone tracking.
   - Tap **Request Quick Quote** to inspect guest pricing inquiry validation.

## 2. Customer Portal Verification (Guideline 2.1, 4.2, 5.1.1)
- **Sign-In Email:** `ios.review.customer@nilelinklogistics.com` *(isolated demo company)*
- **Password:** `[PASTE FROM RELEASE VAULT INTO APP STORE CONNECT APP REVIEW NOTES ONLY]`
- **Verification Path:** Pre-verified isolated review account with deterministic sign-in (no personal phone or rotating SMS/WhatsApp OTP needed for Apple reviewers).
- **Recommended Walkthrough:**
  1. Sign in -> optionally enable or skip **Face ID** quick unlock (denying Face ID falls back cleanly to standard password login — Guideline 5.1.1).
  2. Allow or decline **Notifications** primer (denying keeps the in-app Notifications inbox 100% functional — Guideline 4.5.4).
  3. Inspect **Home**, **Requests** (create 2-step request & view timeline), **Quotes** (Accept/Decline with confirmation), **Invoices** (view physical freight PDF invoice & statement), and **Messages**.
  4. **Native Utility (Guideline 4.2):** Open **Documents -> Upload -> Scan Document** to test hardware Camera capture & document edge crop, OR deny Camera permission and use the **File Picker** fallback. Toggle Airplane Mode during upload to verify persistent **Offline Upload Queue** resumption upon reconnect. Open `nilelink://requests/req_prev_0041` to verify deep linking.
  5. **In-App Account Deletion (Guideline 5.1.1(v)):** Open **Account -> Settings -> Delete Account** to inspect the full permanent deletion workflow (password check, shared web-portal impact disclosure, sub-account vs sole-admin handoff, and processing timeline). Public web deletion is also live at `https://nilelinklogistics.com/en/delete-account`.

## 3. Operations Staff Verification (Isolated Sandbox Staff Role)
- **Sign-In Email:** `ios.review.staff@nilelinklogistics.com` *(isolated sandbox staff role)*
- **Password:** `[PASTE FROM RELEASE VAULT INTO APP STORE CONNECT APP REVIEW NOTES ONLY]`
- **Steps:** Sign out of Customer -> sign in as Staff -> confirm **Team Overview** -> open **Requests -> Update Milestone** (separate Customer Note vs Internal Team Note) -> open **Documents Review Queue** -> open **Create Quote**.
- **Distribution Channel Note (App Store Review Transparency):** The primary public audience is NileLink's multi-company B2B import/export customers (who register via the app/web and track physical freight shipments), plus NileLink's operations coordinators servicing those same shared shipments. Because the app serves external commercial customer companies worldwide (not solely internal employees of a single enterprise), standard **Public App Store distribution** is the appropriate channel (rather than Apple Business Manager / Custom App distribution).

## 4. Physical Goods & Services Clarification (Guideline 3.1.3(e))
- All quotations and invoices displayed in **NileLink Logistics** correspond strictly to **physical, real-world international freight forwarding, container shipping, warehousing, and customs clearance services** fulfilled outside the app.
- No digital goods, digital subscriptions, or unlockable in-app content are sold. Version 1.0 displays itemized quotes and downloadable PDF invoices/statements only; any future payment collection for physical freight services qualifies under **App Store Review Guideline 3.1.3(e)**.

## 5. Reviewer Demo Video Attachment Checklist (`AS04` — 30–60 seconds on Physical iPhone)
Record and attach to App Store Connect Review Notes if requested:
1. Live camera document scan + 4-corner edge crop + Camera denial fallback to File Picker (`0:00–0:20`)
2. Turning Airplane Mode ON -> queueing upload -> turning Airplane Mode OFF -> automatic single-upload resume (`0:20–0:38`)
3. Tapping `nilelink://` deep link / push notification -> routing directly to shipment timeline + Settings -> Delete Account screen (`0:38–0:55`)
