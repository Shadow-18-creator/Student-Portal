# Student Portal — AI Query Raising & Department Segregation

A zero-friction campus grievance, emergency triage, and department resolution platform built with **React**, **Tailwind CSS**, **Capacitor (Android)**, **Firebase Auth & App Check**, **Supabase Postgres & Storage**, and **Vercel Serverless Functions**.

- **Live App:** https://student-query-portal-three.vercel.app
- **Repository:** https://github.com/Shadow-18-creator/Student-Portal
- **Technical Docs & Security Audit:** [DOCS.md](./DOCS.md)

---

## Core Vision & Workflow

In a college campus, students shouldn't have to figure out which office handles what, and administrators shouldn't have to manually sort hundreds of complaints.

1. **Describe the Problem in Plain English (or Hinglish):** Logged-in students type their issue into a single text box (with optional photo evidence) — their verified profile is automatically retrieved and linked.
2. **Automatic AI Triage & Routing (`classifier.js`):** A 5-stage AI chain (`Gemini 2.5 Pro` → `2.5 Flash` → `2.0 Flash` → `2.0 Flash-Lite` → offline `Smart Rule Engine`) reads the query, determines **severity** (`Low`, `Medium`, `High`, `Critical`) and **target SLA**, and routes it straight to the responsible department:
   - **`IT`** — Wi-Fi/network, college portal/ERP/website outages, login/OTP, lab hardware, and **administrative documentation** (roll numbers, ID cards, document submission/records).
   - **`EXAM`** — Exams, hall tickets, marksheets, grades, revaluation, timetables, attendance, and **academic/teacher/subject issues**.
   - **`HOSTEL`** — Mess food quality/hygiene, hostel rooms, warden, curfew, outpass, laundry, and pests.
   - **`MAINTENANCE`** — Plumbing, water coolers, washrooms, electrical fixtures, AC/fans, carpentry (doors, locks, benches), lifts, cleaning/housekeeping, and gardens/grounds.
   - **`MEDICAL`** — Injuries, fractures, illness, fainting, bleeding, ambulance, and campus health center needs (`1h` SLA).
   - **`DISCIPLINARY`** — Violence, assault, fights, ragging, harassment, threats, theft, weapons, and campus security (`2h` SLA).
   - **`DEAN`** — Master Admin oversight across all campus departments and SLA escalations.
3. **Prioritization & Resolution:** Issues surface on **Most Upvoted** and **Most Critical** leaderboards, while department dashboards sort by severity, track SLA timers, preserve remark history, and send browser/email alerts for `Critical` incidents.

---

## Key Features

### 1. Authentication, Privacy & Admin Traceability
- **Firebase Auth & App Check:** Email/Password and Passwordless Email Link login protected with **Google reCAPTCHA Enterprise**.
- **Confidential Public Feed + Admin Lookup:** Public ticket cards and search keep students anonymous (`Campus Student (Anonymous)`) to prevent peer retaliation, while unlocked Department/Dean dashboards reveal the verified student's name, branch/year/roll, email, and `📞` phone number (with full admin search).
- **My Profile (`👤 Profile`):** Locked verified campus details, editable private phone number, and **Current Ongoing** vs **Past Resolved** tickets.
- **Query Withdrawal (`DELETE /api/tickets`):** Students can delete their own past queries from the board while automatically notifying the assigned department.
- **Dean Announcements (`AnnouncementPanel.jsx`):** Right-hand campus announcements channel where the Dean can publish updates and students can read them.

### 2. Emergency Helplines (Online & Offline)
- **Live Pop-Up While Typing:** Detects `MEDICAL`, `FIRE`, and `POLICE` emergencies (in English and Hinglish, e.g. *"bone got broken"*, *"haddi toot gayi"*, *"marpeet"*, *"short circuit"*) and displays one-tap `tel:` cards.
- **Dedicated `🚨 Emergency` Directory:** Lists national toll-free numbers (`112`, `108`, `102`, `101`, `100`, `1091`, `1800-180-5522`) alongside campus helper numbers routed with the user's caller ID.

### 3. Offline Fallback & Cellular SMS Routing
- **PWA Offline Queue (`src/sw.js`):** When campus Wi-Fi/mobile data drops, queries classify locally via `Smart Rule Engine`, save to `localStorage` + IndexedDB (`student-portal-offline-db`), and auto-sync once connectivity and auth restore.
- **Cellular SMS Fallback (`api/sms-intake.js`, `SmsIntakePanel.jsx`):** Offline submissions offer a one-tap `sms:` link pre-addressed to the department's intake number. Admins can receive SMS via webhook (Twilio / Android SMS Forwarder) or paste them into **Admin Query Raiser**, which verifies the sender's phone against `public.profiles`, runs online AI triage, and posts a standard ticket without exposing PII publicly.

### 4. Android App (Capacitor), Performance, Light/Dark Mode & Security
- **Android App (`android/`, `capacitor.config.json`):** Bundled with Capacitor (`com.college.studentportal`) so students can open the app 100% offline, route `/api/*` calls via `src/utils/apiBase.js` to Vercel production with CORS/`OPTIONS` support, and launch native `tel:`/`sms:` intents via Android 11+ `<queries>` in `AndroidManifest.xml`.
- **Responsive Multi-Device UI:** Adapts cleanly across mobile phones (`viewport-fit=cover` + safe-area insets), tablets (`md:` grids), laptops, and desktop monitors (`max-w-[1440px]`).
- **Mobile-First Speed:** Optimistic UI for upvotes and status updates, 8-item ticket pagination, `content-visibility: auto` on cards, lazy-loaded modals, deferred reCAPTCHA/App Check, and no GPU-heavy `backdrop-blur` or fixed gradients.
- **Light & Dark Mode (`🌙 / ☀️`):** Persisted in `localStorage` (`student_portal_theme`).
- **Hardened Backend & Security Headers:** Firebase JWT verification (`jose`), constant-time passcode checks (`crypto.timingSafeEqual`), `SUPABASE_SERVICE_ROLE_KEY` server isolation, private `ticket-attachments` bucket with 300s signed URLs (`/api/attachments`), `CRON_SECRET`-protected SLA escalation, rate-limited `/api/alert`, and `X-Frame-Options` / `X-Content-Type-Options` / `Referrer-Policy` / `Permissions-Policy` headers in `vercel.json`.
- **SEO & Discoverability (`public/robots.txt`, `public/sitemap.xml`, `index.html`):** Includes search-crawler directives (`Disallow: /api/`), XML sitemap, canonical URL, Open Graph & Twitter Card tags, and Schema.org `WebApplication` JSON-LD structured data.

---

## Future Possibilities

- **Play Store Release & Background SMS Dispatch:** Sign the Android build with a production release keystore for Google Play distribution and add native SMS-permission handling for silent background dispatch where permitted.
- **Role-Based Department Admin Accounts:** Replace the current department passcodes with a Supabase `admin_roles` table mapped directly to verified faculty/proctor/warden email accounts.

---

## Project Structure

```text
├── api/
│   ├── _auth.js                # Firebase JWT verification (jose) & service-role Supabase client
│   ├── profile.js              # Authenticated GET/POST user profile endpoint
│   ├── tickets.js              # Authenticated ticket read/create/delete, upvote, rate & admin update
│   ├── announcements.js        # Campus announcements feed (public GET, Dean-authenticated POST/DELETE)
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
│   ├── components/             # StudentPortal, DepartmentSection, SmsIntakePanel, AnnouncementPanel,
│   │                           # LeaderboardSection, AnalyticsSection, EmergencyModal, EmergencyAlertPopup,
│   │                           # UserProfileModal, TicketAttachmentImage, AuthGate, ProfileSetup
│   ├── utils/                  # apiBase, sla, duplicateCheck, leaderboard, emergencyHelplines, smsOffline,
│   │                           # offlineIdb, localCrypto, recaptcha, ticketStyles
│   ├── App.jsx                 # Main navigation, auth/profile gates, theme toggle, optimistic UI & lazy routes
│   ├── firebase.js             # Firebase Auth/App Check & offline-queued API client
│   ├── supabase.js             # Supabase Realtime listener, Storage upload & RPC client
│   └── sw.js                   # Custom Workbox Service Worker + Background Sync
├── public/
│   ├── robots.txt              # Crawler rules (allows /, disallows /api/) & sitemap link
│   └── sitemap.xml             # Canonical XML sitemap for search engines
├── tests/
│   ├── classifier.test.js      # AI & offline classifier unit tests (6 tests)
│   ├── utils.test.js           # SLA, leaderboard, SMS, emergency & apiUrl unit tests (9 tests)
│   ├── api.test.js             # API auth, validation, rate-limit & SMS webhook tests (20 tests)
│   ├── security.test.js        # Constant-time auth, security headers & SEO tests (4 tests)
│   ├── load/crashtest.js       # Grafana k6 spike test (0 -> 2,000 VUs in 10s)
│   └── reports/                # Saved Vitest, security & k6 spike test reports
├── android/                    # Capacitor Android Studio project & Gradle build
├── capacitor.config.json       # Capacitor config (com.college.studentportal, webDir: dist)
├── classifier.js               # 5-stage AI + weighted offline Smart Rule Engine
├── department.js               # Department configs, POCs, passcodes, SLA hours & seed tickets
├── vercel.json                 # Cron schedule, CORS/no-cache headers & SPA rewrites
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
5. **Run automated tests (4/4 suites, 39/39 tests passing across `tests/`):**
   ```bash
   npm test
   ```
6. **Build & sync the Android app (requires Android Studio / JDK 17+):**
   ```bash
   npm run cap:sync
   npm run cap:open
   ```
   Or build the debug `.apk` directly inside `android/`:
   ```bash
   .\gradlew.bat assembleDebug
   ```

---

## Test & Load-Test Reports

- **Automated Test & Security Report:** [tests/reports/test-and-security-report.md](./tests/reports/test-and-security-report.md)
  - **Vitest (`npm test`):** `4/4` test files passed (`39/39` tests across `classifier`, `utils`, `api`, and `security`).
  - **Dependency Audit (`npm audit --omit=dev`):** `0` runtime vulnerabilities.
- **Grafana k6 Spike Test Report (2,000 VUs):** [tests/reports/k6-spike-test-report.md](./tests/reports/k6-spike-test-report.md)
  - **Profile:** `0 → 2,000 VUs` in `10s`, sustained `2,000 VUs` for `20s` against local Vite preview (`http://127.0.0.1:4173`).
  - **Results:** `54,476` HTTP requests (`1,331.57 req/s`), `0.00%` failed (`0 / 54,476`), `100.00%` checks passed (`108,952 / 108,952`), `p(95) = 437.39ms` (threshold `< 2000ms`).
