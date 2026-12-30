# Technical Documentation & Security Audit

## 1. Dependencies

### Production Dependencies
| Package | Purpose |
|---|---|
| `react`, `react-dom` | UI component framework (`v19`) |
| `firebase` | Firebase Authentication (Email/Password, Email Link), App Check (`ReCaptchaEnterpriseProvider`), and optional Firestore fallback |
| `@supabase/supabase-js` | Supabase Postgres client, Realtime subscriptions, RPC calls, and Storage uploads |
| `jose` | Server-side Firebase ID Token (JWT) verification against Google's JWKS in Vercel Functions |
| `@capacitor/core`, `@capacitor/android` | Native Android WebView wrapper (`com.college.studentportal`) serving bundled `dist/` assets offline |

### Development & Build Dependencies
| Package | Purpose |
|---|---|
| `vite`, `@vitejs/plugin-react` | Fast bundler and React Fast Refresh |
| `tailwindcss`, `@tailwindcss/vite` | Utility-first styling |
| `vite-plugin-pwa` | Generates Service Worker (`src/sw.js` via `injectManifest`) and Web App Manifest |
| `@capacitor/cli` | Syncs web build into `android/` (`npm run cap:sync`) and opens Android Studio |
| `vitest` | Automated unit & API test runner (`npm test`, 35 tests) |

---

## 2. Database Schema & Storage (Supabase `luuhecozsxrehzgqbaxn`)

### Tables (`public` schema, all with Row-Level Security enabled)
1. **`public.profiles`** (RLS: direct `anon` access revoked; read/write only via `/api/profile`)
   - `uid` (`text primary key`) — Verified Firebase UID
   - `college_email`, `name`, `branch`, `year`, `section`, `roll_number`, `phone_number`, `google_email`, `updated_at`
2. **`public.tickets` & `public.public_tickets`** (RLS: `anon` `SELECT`/writes revoked, `student_phone` column dropped, `SELECT` restricted to `authenticated`; sanitized `public.public_tickets` view excludes PII; writes go through `/api/tickets` or `/api/sms-intake`)
   - `id` (`text primary key`, server-generated `TKT-<UUID>`), `student_uid` (FK → `profiles.uid`), `student_name`, `student_email`, `student_profile` (`jsonb`, `phoneNumber` stripped), `query_text` (`CHECK 1..2000 chars`), `summary`, `category`, `severity` (`CHECK Low|Medium|High|Critical`), `status` (`CHECK Open|In Progress|Resolved`), `upvotes`, `voted_by` (`jsonb`), `remark`, `attachment` (`jsonb`), `rating`, `source`, `timeline` (`jsonb`), `escalated_at`, `created_at`
3. **`public.ticket_private_contacts`** (RLS: all direct `anon`/`authenticated` access revoked; `service_role` only)
   - `ticket_id` (`text primary key` FK → `tickets.id`), `student_phone`, `created_at`
4. **`public.sms_offline_inbox`** (RLS: all direct `anon`/`authenticated` access revoked; `service_role` only)
   - `id` (`text primary key`), `department`, `recipient_phone`, `sender_phone`, `raw_sms`, `query_text`, `offline_category`, `offline_severity`, `matched_uid`, `matched_student_name`, `matched_student_email`, `status` (`Pending|Promoted|Dismissed`), `promoted_ticket_id`, `received_at`

### Functions (RPC) & Storage
- **`get_department_ticket_phones(p_dept text, p_passcode text)`** (`SECURITY DEFINER`): Validates department passcode (`IT813`, `HOS813`, `EXM813`, `MNT813`, `DEAN813`) before returning `student_phone` values.
- **`escalate_overdue_tickets()`** (`SECURITY DEFINER`): Marks unresolved tickets past their department's `slaHours` with `escalated_at` and appends `[AUTO-ESCALATED]` to `remark` and `timeline`.
- **Storage Bucket `ticket-attachments`:** Private bucket (`public = false`) with `5 MB` max size, image-only MIME types (`image/jpeg`, `image/png`, `image/webp`, `image/gif`), ticket-scoped `TKT-.../` folder `INSERT` policy, no public `SELECT`, and short-lived (300s) signed URLs served via `/api/attachments`.

---

## 3. API Endpoints (Vercel Serverless Functions)

| Endpoint | Methods | Auth | Purpose |
|---|---|---|---|
| `/api/profile` | `GET`, `POST`, `OPTIONS` | Firebase Bearer JWT (`jose`) | Fetch or upsert the authenticated user's own `profiles` row (`uid` forced from token). |
| `/api/tickets` | `GET`, `POST`, `PATCH`, `DELETE`, `OPTIONS` | Firebase Bearer JWT (`jose`) | Read authenticated tickets (`votedBy` scoped to caller), create tickets (server-generated `TKT-<UUID>` + server-side AI classification), delete owner's past queries with department notice, toggle upvotes, rate, and passcode-verified `admin_update`. |
| `/api/announcements` | `GET`, `POST`, `DELETE`, `OPTIONS` | Public `GET` / Dean Passcode `POST`/`DELETE` | Read campus announcements or publish/remove Dean announcements. |
| `/api/attachments` | `POST`, `OPTIONS` | Firebase Bearer JWT (`jose`) | Generate 300-second signed URLs for private `ticket-attachments` paths (with path-traversal validation). |
| `/api/sms-intake` | `GET`, `POST`, `OPTIONS` | `SMS_WEBHOOK_SECRET` (webhook) or Firebase JWT + Dept Passcode (admin) | Ingest Twilio/SMS Forwarder webhooks, manage department SMS inbox, verify sender phone against `profiles`, run AI triage, and promote to standard tickets without exposing PII publicly. |
| `/api/alert` | `POST`, `OPTIONS` | Firebase Bearer JWT (`jose`) + Rate Limit | Logs or emails (via `RESEND_API_KEY`) `Critical` and emergency alerts to an allowlist of official department emails (5 req/min/user). |
| `/api/escalate-sla` | `GET`/`POST` | `CRON_SECRET` (`Bearer` / `x-cron-secret`) | Invokes `escalate_overdue_tickets()` in Supabase daily using `SUPABASE_SERVICE_ROLE_KEY`. |

---

## 4. Security Audit Summary

### `npm audit` Findings
- **Runtime dependencies:** **0 vulnerabilities** (`react`, `firebase`, `@supabase/supabase-js`, `jose`).
- **Dev/Build dependencies:** **4 moderate** advisories in `glob <=14.0.5` / `minimatch 7.0.0–11.0.7` transitive under `vite-plugin-pwa` (`workbox-build` build-time only; not shipped in the browser bundle).

### Gemini CLI Check
- Attempted `gemini -p ...` with `gemini-cli v0.73.0`; exited with: *"This client is no longer supported for Gemini Code Assist for individuals. To continue using Gemini, please migrate to the Antigravity suite of products."* Audit was completed via `npm audit`, Postgres RLS inspection, Vitest API tests, and static code review.

### Security Controls Verified
1. **SQL Injection:** All Supabase queries use parameterized PostgREST / RPC calls; Postgres `CHECK` constraints enforce valid enums and lengths.
2. **Authentication & Spoofing Prevention:** `/api/profile` and `/api/tickets` verify Firebase ID tokens cryptographically and derive `uid` from `payload.sub`; direct `anon` writes on `profiles`, `tickets`, and `ticket_private_contacts` are revoked.
3. **Private Contact Isolation:** Student phone numbers are never stored in `public.tickets` or `TICKETS_CACHE_KEY` and are only returned via `get_department_ticket_phones` when a valid department passcode is supplied.
4. **Client-Side Cache Encryption:** Cached user profiles in `localStorage` are encrypted using Web Crypto `AES-GCM` (`src/utils/localCrypto.js`).
5. **Hardened Endpoints & Tests:** `CRON_SECRET` verification on `/api/escalate-sla`, Firebase JWT + official `pocEmail` allowlist + rate limiting on `/api/alert`, private `ticket-attachments` with `/api/attachments` signed URLs, server-side ticket ID/classification on `POST /api/tickets`, anonymous public feed with admin-only student lookup/search, and `29/29` Vitest tests passing across `tests/classifier.test.js`, `tests/utils.test.js`, and `tests/api.test.js`.
6. **Frontend Performance & Theme:** Optimistic UI updates for upvotes and admin actions, 12-item ticket feed pagination, lazy-loaded `EmergencyModal` split from `EmergencyAlertPopup`, and Tailwind v4 Light/Dark mode (`student_portal_theme`).
7. **Remaining Roadmap:** Replace demo department passcodes (`IT813`, `HOS813`, `EXM813`, `MNT813`, `DEAN813`) with real role-based department admin accounts mapped in Supabase (`admin_roles`).