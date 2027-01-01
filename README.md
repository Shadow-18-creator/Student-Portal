# Student Portal — AI Query Raising & Department Segregation

A campus grievance, emergency triage, and department resolution platform built with **React 19**, **Tailwind CSS v4**, **Capacitor (Android)**, **Firebase Auth & App Check**, **Supabase Postgres & Storage**, and **Vercel Serverless Functions**.

- **Live Web App:** https://student-query-portal-three.vercel.app
- **Repository:** https://github.com/Shadow-18-creator/Student-Portal
- **Technical Docs:** [DOCS.md](./DOCS.md)
- **Comprehensive Test & Security Audit:** [COMPREHENSIVE_TEST_GAP_AUDIT.md](./COMPREHENSIVE_TEST_GAP_AUDIT.md)

---

## Core Workflow

1. **Plain-English / Hinglish Query Submission:** Authenticated students describe an issue in one box (with optional image attachment). Verified student profile data is linked automatically.
2. **5-Stage AI Triage & Routing (`classifier.js`):** Queries pass through `Gemini 2.5 Pro` → `Gemini 2.5 Flash` → `Gemini 2.0 Flash` → `Gemini 2.0 Flash-Lite` → offline `Smart Rule Engine` to assign **severity** (`Low`, `Medium`, `High`, `Critical`), **SLA target**, and **department**:
   - **`IT`** (`12h` SLA) — Wi-Fi/network, portal/ERP outages, login/OTP, lab hardware, roll numbers, and document submissions.
   - **`EXAM`** (`4h` SLA) — Exams, hall tickets, marksheets, grades, revaluation, timetables, attendance, and academic issues.
   - **`HOSTEL`** (`6h` SLA) — Mess food quality/hygiene, rooms, warden, curfew, outpass, laundry, and pests.
   - **`MAINTENANCE`** (`8h` SLA) — Plumbing, water coolers, washrooms, electrical fixtures, AC/fans, carpentry, lifts, housekeeping, and grounds.
   - **`MEDICAL`** (`1h` SLA) — Injuries, fractures, illness, fainting, bleeding, ambulance, and health-center emergencies.
   - **`DISCIPLINARY`** (`2h` SLA) — Violence, assault, fights, ragging, harassment, threats, theft, weapons, and campus security.
   - **`DEAN`** (`24h` SLA) — Cross-department oversight, SLA escalations, and campus-wide announcements.
3. **Prioritization, Resolution & Withdrawal:** Issues rank on **Most Upvoted** and **Most Critical** leaderboards. Students can withdraw their own past queries (`DELETE /api/tickets`), which automatically notifies the assigned department.

---

## Key Features

- **Authentication & Privacy:** Firebase Email/Password and Passwordless Email Link login with Google reCAPTCHA Enterprise. Public UI cards mask student identities (`Campus Student (Anonymous)`), while department/Dean views retrieve private contact numbers via RPC (`get_department_ticket_phones`).
- **Emergency Helplines (Online & Offline):** Live keyword detection (`MEDICAL`, `FIRE`, `POLICE`) in English and Hinglish pops up one-tap `tel:` cards while typing, backed by a dedicated `🚨 Emergency` directory.
- **PWA Offline Queue & Cellular SMS Fallback:** Offline queries classify locally via `Smart Rule Engine`, persist in `localStorage` + IndexedDB (`student-portal-offline-db`), and offer a one-tap `sms:` link (`src/utils/smsOffline.js`). Admins can ingest SMS webhooks or paste SMS text into **Admin Query Raiser** (`/api/sms-intake`) to verify the sender's phone against `public.profiles` and promote to a standard ticket.
- **Dean Announcements Channel (`AnnouncementPanel.jsx`):** Right-hand feed where the Dean publishes/deletes campus announcements (`/api/announcements`) and students read updates.
- **Capacitor Android App (`android/`):** Bundles `dist/` for 100% offline startup (`com.college.studentportal`), routes `/api/*` calls via `src/utils/apiBase.js` to Vercel production with CORS/`OPTIONS` support, and declares `tel:`, `sms:`, and `smsto:` `<queries>` in `AndroidManifest.xml`.
- **Responsive Multi-Device UI & Light/Dark Mode:** Adapts across phones (`viewport-fit=cover`, safe-area insets), tablets (`md:` grids), laptops, and large desktops (`max-w-[1440px]`) with persisted Light/Dark mode (`student_portal_theme`).
- **Security & SEO:** Firebase JWT verification (`jose`), constant-time passcode checks (`crypto.timingSafeEqual`), private `ticket-attachments` bucket (`5 MB`, image-only MIME types, 300s signed URLs), `CRON_SECRET`-protected SLA escalation, rate-limited `/api/alert`, HTTP security headers in `vercel.json`, `public/robots.txt`, `public/sitemap.xml`, and JSON-LD/Open Graph metadata in `index.html`.

---

## Project Structure

```text
├── api/
│   ├── _auth.js                # Firebase JWT verification (jose), service Supabase client & timingSafeEqual helpers
│   ├── profile.js              # Authenticated GET/POST user profile endpoint
│   ├── tickets.js              # Authenticated ticket read/create/delete, upvote, rate & admin update
│   ├── announcements.js        # Campus announcements feed (GET, Dean-authenticated POST/DELETE)
│   ├── attachments.js          # Authenticated 300s signed URL generator for private ticket attachments
│   ├── sms-intake.js           # Twilio/SMS Forwarder webhook, Admin SMS inbox & phone-verified AI promotion
│   ├── alert.js                # Authenticated, rate-limited & allowlisted critical alert endpoint
│   └── escalate-sla.js         # Cron-secret-protected Vercel Cron SLA escalation endpoint
├── supabase/
│   ├── schema.sql              # Initial profiles & tickets tables + Realtime
│   ├── security_migration.sql  # ticket_private_contacts, passcode RPC & CHECK constraints
│   ├── storage_and_sla.sql     # Private ticket-attachments bucket & escalate_overdue_tickets() RPC
│   ├── lockdown_rls.sql        # Revokes anon writes, restricts tickets SELECT, exposes public_tickets view
│   ├── sms_intake.sql          # sms_offline_inbox table (service_role only)
│   └── announcements.sql       # announcements table & authenticated read policy
├── src/
│   ├── components/             # StudentPortal, DepartmentSection, SmsIntakePanel, AnnouncementPanel,
│   │                           # LeaderboardSection, AnalyticsSection, EmergencyModal, EmergencyAlertPopup,
│   │                           # UserProfileModal, TicketAttachmentImage, AuthGate, ProfileSetup
│   ├── utils/                  # apiBase, sla, duplicateCheck, leaderboard, emergencyHelplines, smsOffline,
│   │                           # offlineIdb, localCrypto, recaptcha, ticketStyles
│   ├── App.jsx                 # Main navigation, auth/profile gates, theme toggle & lazy routes
│   ├── firebase.js             # Firebase Auth/App Check & offline-queued API client
│   ├── supabase.js             # Supabase Realtime listener, Storage upload & RPC client
│   └── sw.js                   # Custom Workbox Service Worker + Background Sync
├── public/
│   ├── robots.txt              # Crawler rules (allows /, disallows /api/) & sitemap link
│   └── sitemap.xml             # Canonical XML sitemap
├── tests/
│   ├── classifier.test.js      # Offline classifier & emergency detection tests (6 tests)
│   ├── utils.test.js           # SLA, leaderboard, SMS, emergency & apiUrl tests (9 tests)
│   ├── security.test.js        # Constant-time auth, security headers & SEO tests (4 tests)
│   ├── api.test.js             # Mocked API auth, validation, rate-limit & SMS webhook tests (20 tests)
│   ├── audit-gaps.test.js      # OPTIONS/405, sanitization, DB error & null-boundary tests (8 tests)
│   ├── load/                   # Grafana k6 scripts (crashtest.js, baseline-and-gradual.js, mixed-assets.js)
│   └── reports/                # Saved Vitest, security & k6 benchmark reports
├── android/                    # Capacitor Android Studio project & Gradle build
├── capacitor.config.json       # Capacitor config (com.college.studentportal, webDir: dist)
├── classifier.js               # 5-stage AI + weighted offline Smart Rule Engine
├── department.js               # Department configs, POCs, passcodes, SLA hours & seed tickets
├── vercel.json                 # Cron schedule, security/CORS/no-cache headers & SPA rewrites
└── vite.config.js              # Vite + React + Tailwind + VitePWA + chunk splitting
```

---

## Local Setup & Commands

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:** Copy `.env.example` to `.env` and set Firebase (`VITE_FIREBASE_*`), Supabase (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), `VITE_GEMINI_API_KEY`, `CRON_SECRET`, `SMS_WEBHOOK_SECRET`, and optional `RESEND_API_KEY`.
3. **Apply Supabase SQL migrations** (in order): `schema.sql` → `security_migration.sql` → `storage_and_sla.sql` → `lockdown_rls.sql` → `sms_intake.sql` → `announcements.sql`.
4. **Run locally:**
   ```bash
   npm run dev
   ```
5. **Run automated tests (`5/5` suites, `47/47` tests passing):**
   ```bash
   npm test
   ```
6. **Build & sync Android app (requires Android Studio / JDK 17+):**
   ```bash
   npm run cap:sync
   npm run cap:open
   ```
   Or build the debug `.apk` directly inside `android/`:
   ```bash
   .\gradlew.bat assembleDebug
   ```

---

## Test, Security & Load-Test Reports

- **Full Gap & Reliability Audit:** [COMPREHENSIVE_TEST_GAP_AUDIT.md](./COMPREHENSIVE_TEST_GAP_AUDIT.md)
- **Unit/API/Security Summary:** [tests/reports/test-and-security-report.md](./tests/reports/test-and-security-report.md)
  - **Vitest (`npm test`):** `5/5` test files passed (`47/47` tests across `classifier`, `utils`, `security`, `api`, and `audit-gaps`). *(Note: API tests use mocked `verifyFirebaseToken` and `getServiceSupabase`; live Firebase/Supabase/E2E integration tests remain blocked without isolated staging credentials.)*
  - **Dependency Audit (`npm audit --omit=dev`):** `0` runtime vulnerabilities.
- **Grafana k6 Benchmarks (Local `vite preview` at `http://127.0.0.1:4173`):** [tests/reports/k6-spike-test-report.md](./tests/reports/k6-spike-test-report.md)
  - **Spike (`tests/load/crashtest.js`, `0 → 2,000 VUs`):** `54,476` requests (`1,331.57 req/s`), `0.00%` failed, `p(95) = 437.39ms` (**PASSED**).
  - **Gradual (`tests/load/baseline-and-gradual.js`, `10 → 250 VUs`):** `4,986` requests (`164.22 req/s`), `0.00%` failed, `p(95) = 3.45ms` (**PASSED**).
  - **Burst Batch (`tests/load/mixed-assets.js`, `100 VUs × 4` batch):** `7.75%` (`124/1,600`) refused by local `vite preview` TCP backlog (**ABORTED**).

---

## Known Limitations & Roadmap

- **Client-Bundled Passcodes:** `department.js` currently holds department/Dean passcodes and is imported by the frontend; production deployment requires moving admin authorization to server-side RBAC.
- **API PII Scoping & Upvote Concurrency:** `GET /api/tickets` should restrict `studentName`/`studentEmail`/`studentProfile` to verified admins/owners, and `PATCH /api/tickets` (`upvote`) should be migrated to an atomic Postgres RPC.
- **CI/CD & E2E:** Add GitHub Actions workflows and Playwright browser E2E tests.
