# Technical Documentation & Security Audit

## 1. Dependencies

### Production Dependencies
| Package | Purpose |
|---|---|
| `react`, `react-dom` | UI component framework (`v19`) |
| `firebase` | Firebase Authentication (Email/Password, Email Link), App Check (`ReCaptchaEnterpriseProvider`), and optional Firestore fallback |
| `@supabase/supabase-js` | Supabase Postgres client, Realtime subscriptions, RPC calls, and Storage uploads |
| `jose` | Server-side Firebase ID Token (JWT) verification against Google's JWKS in Vercel Functions |

### Development & Build Dependencies
| Package | Purpose |
|---|---|
| `vite`, `@vitejs/plugin-react` | Fast bundler and React Fast Refresh |
| `tailwindcss`, `@tailwindcss/vite` | Utility-first styling |
| `vite-plugin-pwa` | Generates Service Worker (`src/sw.js` via `injectManifest`) and Web App Manifest |
| `vitest` | Automated unit & API test runner (`npm test`) |

---

## 2. Database Schema & Storage (Supabase `luuhecozsxrehzgqbaxn`)

### Tables (`public` schema, all with Row-Level Security enabled)
1. **`public.profiles`** (RLS: direct `anon` access revoked; read/write only via `/api/profile`)
   - `uid` (`text primary key`) — Verified Firebase UID
   - `college_email`, `name`, `branch`, `year`, `section`, `roll_number`, `phone_number`, `google_email`, `updated_at`
2. **`public.tickets`** (RLS: `SELECT` for `anon`/`authenticated` Realtime feed; direct `INSERT`/`UPDATE`/`DELETE` revoked; writes go through `/api/tickets`)
   - `id` (`text primary key`), `student_uid` (FK → `profiles.uid`), `student_name`, `student_email`, `student_profile` (`jsonb`, `phoneNumber` stripped), `query_text` (`CHECK 1..2000 chars`), `summary`, `category`, `severity` (`CHECK Low|Medium|High|Critical`), `status` (`CHECK Open|In Progress|Resolved`), `upvotes`, `voted_by` (`jsonb`), `remark`, `attachment` (`jsonb`), `rating`, `source`, `timeline` (`jsonb`), `escalated_at`, `created_at`
3. **`public.ticket_private_contacts`** (RLS: all direct `anon`/`authenticated` access revoked)
   - `ticket_id` (`text primary key` FK → `tickets.id`), `student_phone`, `created_at`

### Functions (RPC) & Storage
- **`get_department_ticket_phones(p_dept text, p_passcode text)`** (`SECURITY DEFINER`): Validates department passcode (`IT813`, `HOS813`, `EXM813`, `MNT813`, `DEAN813`) before returning `student_phone` values.
- **`escalate_overdue_tickets()`** (`SECURITY DEFINER`): Marks unresolved tickets past their department's `slaHours` with `escalated_at` and appends `[AUTO-ESCALATED]` to `remark` and `timeline`.
- **Storage Bucket `ticket-attachments`:** Public-read bucket for ticket photo evidence (up to 5 MB).

---

## 3. API Endpoints (Vercel Serverless Functions)

| Endpoint | Methods | Auth | Purpose |
|---|---|---|---|
| `/api/profile` | `GET`, `POST` | Firebase Bearer JWT (`jose`) | Fetch or upsert the authenticated user's own `profiles` row (`uid` forced from token). |
| `/api/tickets` | `POST`, `PATCH` | Firebase Bearer JWT (`jose`) | Create tickets (`student_uid` forced from token), toggle single-user upvotes, owner-only resolution rating, and passcode-verified `admin_update`. |
| `/api/alert` | `POST` | Public/App | Logs or emails (via `RESEND_API_KEY`) `Critical` and `MEDICAL`/`FIRE`/`POLICE` ticket alerts. |
| `/api/escalate-sla` | `GET`/`POST` | Vercel Cron (`0 0 * * *`) | Invokes `escalate_overdue_tickets()` in Supabase daily. |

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
5. **Recommended Next Hardening:** Add `Authorization: Bearer ${CRON_SECRET}` verification on `/api/escalate-sla` and Firebase JWT verification on `/api/alert` if `RESEND_API_KEY` is enabled.