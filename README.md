# Student Portal — AI Query Raising & Department Segregation

An offline-capable, full-stack campus grievance and query management platform built with **React**, **Tailwind CSS**, **Vite PWA**, **Firebase Auth & App Check**, **Supabase Postgres & Storage**, and **Vercel Serverless Functions**.

- **Live App:** https://student-query-portal-three.vercel.app
- **Repository:** https://github.com/Shadow-18-creator/Student-Portal
- **Technical Docs & Security Audit:** [DOCS.md](./DOCS.md)

---

## Key Features

### 1. Authentication & Campus Profile
- **Firebase Auth:** Sign In, Create Account, and Passwordless **Email Link** login for College Outlook Email IDs, protected with **Google reCAPTCHA Enterprise** and **Firebase App Check**.
- **First-Time Onboarding:** Collects Full Name, College Email ID, Branch, Year, Class & Section, Roll Number, and private Phone Number.
- **My Profile (`👤 Profile`):** Locked verified campus details, editable phone number, and separated **Current Ongoing Tickets** & **Past Resolved Tickets**.

### 2. Smart Triage Agent & Streamlined Query Raising
- **Auto-Linked Identity:** Logged-in students only type their query (plus optional photo evidence uploaded to **Supabase Storage** `ticket-attachments`); their verified profile is automatically attached on ticket creation.
- **5-Stage AI Fallback Chain (`classifier.js`):**
  1. `gemini-2.5-pro`
  2. `gemini-2.5-flash`
  3. `gemini-2.0-flash`
  4. `gemini-2.0-flash-lite`
  5. **Weighted Multi-Signal `Smart Rule Engine`** (offline fail-safe with negation handling, Hinglish campus slang, and a safety escalation guard).
- **Duplicate Detection:** Suggests upvoting matching active tickets before creating duplicates.
- **Routed & Point-of-Contact Card:** Displays matched department, officer name, office room, email, severity badge, and target SLA hours.

### 3. Offline-First PWA, Background Sync & Cellular SMS Fallback
- **Service Worker (`src/sw.js`):** Precaches the app shell via `vite-plugin-pwa` (`injectManifest`) with automatic reload on updates.
- **Offline Queue & Timeout Protection:** Offline or dropped-connection queries fall back to the offline `Smart Rule Engine` immediately (6s AI timeout, 8s API timeout), save to `localStorage` + IndexedDB (`student-portal-offline-db`), and auto-sync once Firebase Auth hydrates back online.
- **Offline Cellular SMS Routing & Admin SMS Intake:** When offline, students get a one-tap `sms:` button pre-filled with `[SP-SMS|<CATEGORY>|<SEVERITY>]` addressed to the department's `pocPhone`. Admins view incoming SMS (from Twilio/Android SMS Forwarder webhooks or manual paste) in **SMS / Offline Intake**, verify the sender's phone against `public.profiles`, run online AI classification, and promote it to a standard ticket without exposing PII publicly.

### 4. Emergency Helplines (Online & Offline)
- **Live Pop-Up While Typing:** Detects `MEDICAL`, `FIRE`, and `POLICE` keywords offline in milliseconds and surfaces one-tap `tel:` call cards.
- **Dedicated `🚨 Emergency` Directory:** Lists Toll-Free National (`112`, `108`, `102`, `101`, `100`, `1091`, `1800-180-5522`) and Campus/Local numbers, routing calls with the user's profile phone number.

### 5. Dual Leaderboards, Department Admin, Analytics & Theme
- **Dual Leaderboards (`🏆 Leaderboard`):** **Most Upvoted Issues** (1 active vote per user) and **Most Critical Issues** (ranked by unresolved urgency, severity, and SLA age), with filters, pagination, and role-gated modal controls.
- **Anonymous Public Feed + Admin Student Lookup:** Public ticket cards and search hide student names, emails, and phone numbers (`Campus Student (Anonymous)`), while unlocked **Department Dashboards (`IT`, `HOSTEL`, `EXAM`, `MAINTENANCE`, `DEAN`)** reveal full student details and include an admin search bar (name, roll, email, phone, or ticket ID).
- **Analytics (`📊 Analytics`):** Campus KPIs, department resolution progress, severity breakdown, and CSV/JSON export.
- **Light & Dark Mode (`🌙 / ☀️`):** Persisted in `localStorage` (`student_portal_theme`) with Tailwind v4 `@custom-variant dark` styling.

### 6. Security & Performance Architecture
- **Server-Side Firebase JWT Verification:** `/api/profile`, `/api/tickets`, `/api/alert`, `/api/attachments`, and `/api/sms-intake` verify Firebase ID tokens via `jose` against Google's JWKS before acting with `SUPABASE_SERVICE_ROLE_KEY`.
- **Alert, Cron & Private Attachment Hardening:** `/api/alert` enforces an official department `pocEmail` allowlist and per-user rate limiting; `/api/escalate-sla` requires `CRON_SECRET` and uses `SUPABASE_SERVICE_ROLE_KEY`; `ticket-attachments` is a private bucket with ticket-scoped folder, MIME-type, and 5 MB size limits, viewed via short-lived signed URLs from `/api/attachments`.
- **Supabase RLS & Contact Isolation:** Direct `anon` writes are revoked (`supabase/lockdown_rls.sql`); `public.public_tickets` excludes PII; student phone numbers are stored in `public.ticket_private_contacts` (no public `SELECT`) and fetched only via the passcode-verified `get_department_ticket_phones` RPC.
- **Speed & Mobile Optimizations:** Optimistic UI for upvotes and admin updates, 12-item ticket feed pagination (**Show More Tickets**), encrypted local profile cache (`AES-GCM`), lazy-loaded route/modal chunks (`EmergencyModal` split from `EmergencyAlertPopup`), and a lightweight CSS gradient backdrop.

---

## Project Structure

```text
├── api/
│   ├── _auth.js                # Firebase JWT verification (jose) & service-role Supabase client
│   ├── profile.js              # Authenticated GET/POST user profile endpoint
│   ├── tickets.js              # Authenticated ticket read/create (server UUID + AI), upvote, rate & admin update
│   ├── attachments.js          # Authenticated signed URL generator for private ticket attachments
│   ├── sms-intake.js           # Twilio/SMS Forwarder webhook, Admin SMS inbox & phone-verified AI promotion
│   ├── alert.js                # Authenticated, rate-limited & allowlisted critical alert endpoint
│   └── escalate-sla.js         # Cron-secret-protected Vercel Cron SLA escalation endpoint
├── supabase/
│   ├── schema.sql              # Initial profiles & tickets tables + Realtime
│   ├── security_migration.sql  # ticket_private_contacts, passcode RPC & CHECK constraints
│   ├── storage_and_sla.sql     # Private ticket-attachments bucket (MIME/size/path limits) & SLA RPC
│   ├── lockdown_rls.sql        # Revokes anon writes, restricts tickets SELECT, exposes public_tickets view
│   └── sms_intake.sql          # sms_offline_inbox table (RLS locked down to service_role)
├── src/
│   ├── components/             # StudentPortal, DepartmentSection, SmsIntakePanel, LeaderboardSection,
│   │                           # AnalyticsSection, EmergencyModal, EmergencyAlertPopup,
│   │                           # UserProfileModal, TicketAttachmentImage, AuthGate, ProfileSetup
│   ├── utils/                  # sla, duplicateCheck, leaderboard, emergencyHelplines, smsOffline,
│   │                           # offlineIdb, localCrypto, recaptcha, ticketStyles
│   ├── App.jsx                 # Main navigation, auth/profile gates, notifications & lazy routes
│   ├── firebase.js             # Firebase Auth/App Check & offline-queued API client
│   ├── supabase.js             # Supabase Realtime listener, Storage upload & RPC client
│   └── sw.js                   # Custom Workbox Service Worker + Background Sync
├── classifier.js               # 5-stage AI + weighted offline Smart Rule Engine
├── department.js               # Department configs, POCs, passcodes, SLA hours & seed tickets
├── vercel.json                 # Cron schedule, no-cache SW/HTML headers & SPA rewrites
└── vite.config.js              # Vite + React + Tailwind + VitePWA + chunk splitting
```

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:** Copy `.env.example` to `.env` and fill in your keys:
   - `VITE_GEMINI_API_KEY`
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - *(Vercel server-only)* `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `SMS_WEBHOOK_SECRET`, `RESEND_API_KEY` (optional)
3. **Apply Supabase SQL files** (in order) in Supabase SQL Editor:
   1. `supabase/schema.sql`
   2. `supabase/security_migration.sql`
   3. `supabase/storage_and_sla.sql`
   4. `supabase/lockdown_rls.sql`
   5. `supabase/sms_intake.sql`
4. **Run locally:**
   ```bash
   npm run dev
   ```
   *(For full `/api/*` serverless testing locally, run `npx vercel dev`.)*
5. **Run automated tests:**
   ```bash
   npm test
   ```
