# Comprehensive Test Gap Analysis, Reliability Audit & Execution Report

- **Audit Date:** 2027-01-01
- **Repository:** `Shadow-18-creator/Student-Portal`
- **Environment:** Windows (local workspace), Node/Vite `8.4.2`, Vitest `5.1.2`, Grafana `k6 v2.4.0` (`windows/amd64`)

---

## A. Executive Summary

- **Overall Testing Health:** Moderate at the unit/mocked-API level (**47/47 Vitest tests passing across 5 files**), **weak at real integration, E2E, and security-isolation levels**.
- **Major Risks:**
  1. **Client-Side Secret Exposure (Critical):** `department.js` contains plaintext department & Dean passcodes (`IT813`, `HOS813`, `DEAN813`, etc.) and is imported into the public frontend bundle (`src/App.jsx`), allowing anyone to inspect the bundle and gain full Dean/department admin powers.
  2. **Authenticated PII Exposure in `GET /api/tickets` (High):** Every authenticated student receives `studentName`, `studentEmail`, and `studentProfile` for all tickets in the API JSON payload, even though the UI masks them on the public feed.
  3. **Race Condition in `PATCH /api/tickets` (`upvote`) (High):** Non-atomic read-modify-write in Node.js loses concurrent upvotes.
  4. **Mock-Heavy API Tests (High):** `tests/api.test.js` and `tests/audit-gaps.test.js` mock `verifyFirebaseToken` and `getServiceSupabase`, leaving real Firebase JWKS verification, Supabase RLS policies, and Postgres SQL constraints **untested** in CI.
  5. **No CI/CD Pipeline:** `.github/workflows` is absent; tests and builds are only run manually.
- **Production-Readiness Assessment:** **Not production-ready for untrusted campus deployment** until hardcoded client-side passcodes are replaced with server-side RBAC/credentials, `GET /api/tickets` stops returning PII to non-admin callers, and upvote concurrency is moved to an atomic Postgres RPC.

---

## B. Test Inventory

| Suite / Tool | Scope | Passed | Failed | Skipped | Blocked | Environment |
|---|---|---:|---:|---:|---:|---|
| `tests/classifier.test.js` | Offline `keywordClassify` & `detectEmergencyType` | 6 | 0 | 0 | 0 | Vitest `5.1.2` (local) |
| `tests/utils.test.js` | Leaderboard, SLA, duplicates, offline SMS, `apiUrl`, helplines | 9 | 0 | 0 | 0 | Vitest `5.1.2` (local) |
| `tests/security.test.js` | `safeEqualSecret`, `verifyDeptPasscode`, `vercel.json` headers, SEO | 4 | 0 | 0 | 0 | Vitest `5.1.2` (local) |
| `tests/api.test.js` | Mocked API auth, ticket CRUD, `/api/alert`, `/api/sms-intake` | 20 | 0 | 0 | 0 | Vitest `5.1.2` (mocked) |
| `tests/audit-gaps.test.js` | `OPTIONS`, `405`, attachment/length sanitization, DB errors, `CRON_SECRET`, null boundary | 8 | 0 | 0 | 0 | Vitest `5.1.2` (mocked) |
| `tests/load/crashtest.js` | `0 → 2,000 VU` spike on local preview | 1 (all checks) | 0 | 0 | 0 | `k6 v2.4.0` (`127.0.0.1:4173`) |
| `tests/load/baseline-and-gradual.js` | `10 → 50 → 250 VU` gradual load on local preview | 1 (all checks) | 0 | 0 | 0 | `k6 v2.4.0` (`127.0.0.1:4173`) |
| `tests/load/mixed-assets.js` | `100 VU` 4-way `http.batch` burst on local preview | 0 | 1 (aborted) | 0 | 0 | `k6 v2.4.0` (`127.0.0.1:4173`) |
| Live Firebase/Supabase E2E & Browser E2E | Real JWT, live Postgres RLS/RPC, real Twilio/Resend, headless browser suite | 0 | 0 | 0 | 4 | Blocked (no isolated staging credentials or Playwright suite in repo) |

---

## C. Test Coverage Matrix

| Feature / Module | Existing Coverage | Missing Tests | Result | Risk |
|---|---|---|---|---|
| `classifier.js` (`keywordClassify`) | 6 unit tests + 1 boundary test | Live Gemini API fallback chain (`classifyQuery` network failure / timeout) | Tested & Passed (with `BUG-09` documented) | Medium |
| `api/tickets.js` | Mocked GET/POST/PATCH/DELETE + sanitization | Real Postgres concurrency (`upvote`), `admin_update` invalid status/category validation, PII scoping | Tested (mocked) | **High** |
| `api/profile.js` | Mocked 401/400/200 | Field length/format validation, concurrent profile updates | Tested (mocked) | Medium |
| `api/announcements.js` | Mocked GET/POST/DELETE | `announcements.sql` live RLS verification | Tested (mocked) | Medium |
| `api/attachments.js` | Mocked path traversal & batch limit | Real Supabase Storage upload MIME/size enforcement | Tested (mocked) | Medium |
| `api/alert.js` | Rate limit (5/min/user) & allowlist | Resend non-2xx (`!resp.ok`) handling, distributed serverless rate limit | Tested (mocked) | Medium |
| `api/escalate-sla.js` | `CRON_SECRET` & RPC failure propagation | Live Postgres `escalate_overdue_tickets()` execution | Tested (mocked) | Medium |
| `api/sms-intake.js` | Mocked webhook & `raise_from_phone` | Live Twilio signature header (`X-Twilio-Signature`), malformed JSON vs form body | Tested (mocked) | Medium |
| `api/_auth.js` | `safeEqualSecret`, `verifyDeptPasscode` | Real `jose` `jwtVerify` against expired/tampered Firebase JWT | Partially Tested (`verifyFirebaseToken` mocked in API suite) | **High** |
| Frontend Components (`src/components/*`) | None (0 React component / Playwright tests) | AuthGate, StudentPortal submission, Offline IDB sync, Dark mode, Mobile E2E | **Not Tested / Blocked** | **High** |
| Supabase Migrations (`supabase/*.sql`) | Schema review only | Automated migration/RLS verification against disposable Postgres | **Blocked** (no local Supabase CLI / test DB) | **High** |

---

## D. Confirmed Bugs and Problems

1. **`BUG-01` (Critical — Security): Hardcoded Admin Passcodes Shipped in Client Bundle**
   - **Location:** `department.js` (`passcode: "IT813"`, `"HOS813"`, `"EXM813"`, `"MNT813"`, `"DSC813"`, `"MED813"`, `"DEAN813"`) imported by `src/App.jsx`.
   - **Actual Behaviour:** All department and Dean passcodes are compiled into the public Vite JS bundle (`dist/assets/index-*.js`).
   - **Expected Behaviour:** Admin authorization must never rely on client-bundled passcodes; it should use server-side RBAC/custom claims or server-only secrets.
   - **Status:** **Confirmed Defect** (requires architectural fix by developer).

2. **`BUG-02` (High — Privacy / IDOR): `GET /api/tickets` Exposes Student PII to All Authenticated Users**
   - **Location:** `api/tickets.js` lines 44–60.
   - **Actual Behaviour:** Any authenticated student receives `studentName`, `studentEmail`, and `studentProfile` (roll number, branch, year, section) for all tickets in the JSON response; anonymity is only enforced in React UI rendering.
   - **Expected Behaviour:** `GET /api/tickets` should omit `studentName`, `studentEmail`, and `studentProfile` unless the caller is verified as an authorized department/Dean admin (or owns the ticket).
   - **Status:** **Confirmed Defect**.

3. **`BUG-03` (High — Concurrency): Non-Atomic Upvote Counter (`PATCH /api/tickets`)**
   - **Location:** `api/tickets.js` lines 189–205.
   - **Actual Behaviour:** Reads `voted_by` and `upvotes`, mutates arrays in JS memory, and writes back with `.update(...)`. Concurrent upvotes overwrite each other.
   - **Expected Behaviour:** Use an atomic Postgres RPC (`toggle_ticket_vote`) with row-level locking or `array_append`/`array_remove` in SQL.
   - **Status:** **Confirmed Defect**.

4. **`BUG-04` (Medium — Validation): Missing Allowlist & Bounds Checks on `PATCH /api/tickets` (`admin_update` & `rate`)**
   - **Location:** `api/tickets.js` lines 213–221 and 237–244.
   - **Actual Behaviour:** `admin_update` forwards `updates.status`, `updates.category`, `updates.severity` directly to Supabase without checking valid enums (`Open`/`In Progress`/`Resolved`, etc.); `rate` accepts any `number` without checking `1..5` or empty `{}` patch.
   - **Expected Behaviour:** Validate enums and bounds server-side and return `400` on invalid input.
   - **Status:** **Confirmed Defect**.

5. **`BUG-05` (Medium — Reliability): Silent Failure on `ticket_private_contacts` Upsert & Resend Non-2xx Responses**
   - **Location:** `api/tickets.js` lines 150–158, 293–310; `api/alert.js` lines 95–110.
   - **Actual Behaviour:** `ticket_private_contacts` upsert error is never checked; `api/alert.js` does not check `resp.ok` on Resend API calls and can return `200 { ok: true }` when Resend rejects with `4xx/5xx`.
   - **Expected Behaviour:** Log/handle `ticket_private_contacts` errors explicitly and check `resp.ok` before returning `200 ok: true`.
   - **Status:** **Confirmed Defect**.

6. **`BUG-06` (Medium — Reliability): `keywordClassify(null)` Throws Unhandled `TypeError`**
   - **Location:** `classifier.js` (`keywordClassify`).
   - **Reproduction:** Call `keywordClassify(null)`.
   - **Actual Behaviour:** Throws `TypeError: Cannot read properties of null (reading 'toLowerCase')`.
   - **Expected Behaviour:** Safely coerce `String(text || "")` like `detectEmergencyType` does.
   - **Status:** **Confirmed Defect** (reproduced in `tests/audit-gaps.test.js`).

7. **`BUG-07` (Medium — Performance/Saturation): `vite preview` Refuses Burst `http.batch` Connections at `100 VUs` (`400` Simultaneous Sockets)**
   - **Location:** Local Vite preview HTTP server under `tests/load/mixed-assets.js`.
   - **Actual Behaviour:** `124 / 1,600` (`7.75%`) requests failed with `connectex: No connection could be made` within the first `2s`, triggering `abortOnFail`.
   - **Status:** **Confirmed Local Server Limitation** (does not reflect Vercel Edge CDN).

8. **`BUG-08` (Low — Process): No CI/CD Workflow (`.github/workflows` Missing)**
   - **Actual Behaviour:** No automated test/build gate on push or PR.
   - **Status:** **Confirmed Gap**.

---

## E. Security Findings

### Confirmed Vulnerabilities
- **Critical:** Plaintext department & Dean passcodes in client-bundled `department.js` (`BUG-01`).
- **High:** `GET /api/tickets` leaks `studentName`, `studentEmail`, and `studentProfile` to any authenticated student (`BUG-02`).

### Potential Weaknesses / Architectural Gaps
- **Medium:** `api/alert.js` in-memory `rateLimitStore` (`Map`) resets across Vercel serverless cold starts and instances (needs Redis/Upstash for global enforcement).
- **Medium:** `vercel.json` sets `Access-Control-Allow-Origin: *` on `/api/(.*)` (mitigated by Bearer JWT auth, but stricter origin allowlisting is recommended).
- **Medium:** `supabase/lockdown_rls.sql` policy `auth.role() = 'authenticated'` relies on Supabase Auth sessions, whereas users authenticate with Firebase Auth (meaning direct client Supabase access is effectively `anon` and all reads/writes route through Vercel APIs).
- **Informational:** `api/_auth.js` `verifyFirebaseToken` relies on mocked bypass in `tests/api.test.js`; live `jose` JWKS verification is not exercised in automated tests.

---

## F. Performance and k6 Findings

> **Hardware & Environment:** Windows (`amd64`), local `vite preview --host 127.0.0.1 --port 4173`, `k6 v2.4.0`. These benchmarks measure the local static Vite preview server, **not** live Vercel Edge CDN or Supabase Postgres capacity.

| Script | Workload Profile | Thresholds | Requests | Req/s | Failure Rate | p50 | p90 | p95 | Max | Outcome |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| `tests/load/crashtest.js` (preserved) | `0 → 2,000 VUs` in `10s`, hold `20s`, down `10s` | `rate<0.05`, `p(95)<2000ms` | 54,476 | 1,331.57 | 0.00% | 59.48ms | 333.84ms | 437.39ms | 750.08ms | **PASSED** |
| `tests/load/baseline-and-gradual.js` (new) | `10 → 50 → 250 VUs` over `30s` | `rate<0.01`, `p(95)<500ms` | 4,986 | 164.22 | 0.00% | 1.31ms | 2.90ms | 3.45ms | 21.01ms | **PASSED** |
| `tests/load/mixed-assets.js` (new) | `100 VUs`, 4-way `http.batch` (`/`, `robots.txt`, `sitemap.xml`, `manifest.webmanifest`) | `rate<0.01`, `p(95)<500ms` | 1,600 | 806.70 | **7.75%** | 43.47ms | 87.99ms | 99.27ms | 102.80ms | **ABORTED (`connectex` refused)** |

- **Observed Saturation Point:** Instantaneous `400`-socket burst (`100 VUs × 4` parallel batch connections at `t=0`) exceeded the local `vite preview` TCP listen backlog (`124` refused connections), whereas gradual ramp (`250 VUs`) and single-request-per-VU (`2,000 VUs`) completed with `0.00%` errors.
- **Blocked Load Scenarios:** Stress/soak/DB-heavy/API-heavy benchmarks against Vercel serverless + Supabase Postgres are **blocked** to avoid uncontrolled load or quota exhaustion on production without an isolated staging environment.

---

## G. Database and Integration Findings

- **Tested & Verified (Static SQL Inspection):** `supabase/lockdown_rls.sql`, `supabase/storage_and_sla.sql`, `supabase/announcements.sql`, and `supabase/sms_intake.sql` enforce `service_role`-only access on `ticket_private_contacts` and `sms_offline_inbox`, private `ticket-attachments` (`5 MB`, image-only MIME types), and `CHECK` constraints on `tickets` and `announcements`.
- **Blocked:** Live transaction rollback, foreign-key violation, index performance (`EXPLAIN ANALYZE`), and `escalate_overdue_tickets()` execution could not be run without an isolated test Supabase instance.

---

## H. Frontend and E2E Findings

- **Build Verified:** `npm run build` (`vite v8.4.2`) compiled `107` modules cleanly and generated `dist/sw.js` (`15` precached entries, `1362.79 KiB`).
- **Automated Browser E2E:** **0 automated Playwright/Cypress E2E tests** exist in the repository (`Not Tested / Blocked` for automated CI regression).

---

## I. Missing Tests Added

- **[tests/audit-gaps.test.js](tests/audit-gaps.test.js)** (`8` tests):
  - `OPTIONS` CORS preflight `200` handling across `profile`, `tickets`, `alert`, `attachments`, `announcements`.
  - `405 Method Not Allowed` rejections across unsupported HTTP methods.
  - Path-traversal (`../../etc/passwd`) and XSS (`data:text/html,<script>...`) attachment sanitization + `>2000`-char `queryText` truncation.
  - `400` validation rejections for empty `queryText` and incomplete profile payloads.
  - `403` non-owner `rate` rejection and `400` unsupported `PATCH` action.
  - `500` DB error propagation on `GET /api/tickets` (verifying errors are not masked).
  - Empty/null/5000-char boundary & ReDoS latency check on `keywordClassify` & `detectEmergencyType` (exposing `BUG-06` / `BUG-09`).
  - Fail-closed `500` on `/api/escalate-sla` when `CRON_SECRET` is unset.
- **[tests/load/baseline-and-gradual.js](tests/load/baseline-and-gradual.js)**: Gradual baseline load test (`10 → 50 → 250 VUs`).
- **[tests/load/mixed-assets.js](tests/load/mixed-assets.js)**: Concurrent 4-endpoint batch test (`100 VUs`).

---

## J. Execution Results

| Test Suite | Passed | Failed | Skipped | Blocked |
|---|---:|---:|---:|---:|
| `tests/classifier.test.js` | 6 | 0 | 0 | 0 |
| `tests/utils.test.js` | 9 | 0 | 0 | 0 |
| `tests/security.test.js` | 4 | 0 | 0 | 0 |
| `tests/api.test.js` | 20 | 0 | 0 | 0 |
| `tests/audit-gaps.test.js` | 8 | 0 | 0 | 0 |
| **Total Vitest (`npm test`)** | **47** | **0** | **0** | **0** |
| `tests/load/crashtest.js` (`k6`) | 1 | 0 | 0 | 0 |
| `tests/load/baseline-and-gradual.js` (`k6`) | 1 | 0 | 0 | 0 |
| `tests/load/mixed-assets.js` (`k6`) | 0 | 1 | 0 | 0 |

---

## K. Prioritized Remediation Roadmap

- **P0 (Critical):** Remove hardcoded department/Dean passcodes from client-imported `department.js`; move admin authentication to server-side RBAC / Firebase custom claims or server-only env secrets.
- **P1 (High):** Strip `studentName`, `studentEmail`, and `studentProfile` from `GET /api/tickets` unless requested by a verified admin or the ticket owner; replace JS read-modify-write upvotes with an atomic Postgres RPC; add unmocked JWT + Postgres integration tests on an isolated staging DB.
- **P2 (Medium):** Validate `admin_update` enums (`status`, `category`, `severity`) and `rating` (`1..5`) in `api/tickets.js`; check `resp.ok` on Resend API calls in `api/alert.js`; check `ticket_private_contacts` upsert errors in `api/tickets.js`; add `String(text || "")` null guard in `keywordClassify`; replace in-memory rate limiting with Upstash Redis.
- **P3 (Low):** Add `.github/workflows/ci.yml` running `npm test` + `npm run build`; add Playwright E2E tests for mobile/desktop flows; tighten `Access-Control-Allow-Origin` in `vercel.json`.

---

## L. Final Assessment

- **Functional Correctness:** Core triage, SLA, offline SMS, and CRUD logic pass mocked tests, with confirmed edge-case defects (`keywordClassify(null)` crash, missing `admin_update` enum validation).
- **Security:** **Weak for admin isolation** due to client-bundled passcodes (`BUG-01`) and `GET /api/tickets` PII exposure (`BUG-02`); strong on JWT verification design, `timingSafeEqual`, private storage signed URLs, and HTTP headers.
- **Performance:** Local static bundle serves `>1,300 req/s` (`p95 = 437.39ms` at `2,000 VUs` single-request-per-VU), saturates at `400`-socket instantaneous `http.batch` burst (`7.75%` refused); live API/DB throughput is **untested**.
- **Reliability:** Offline PWA + IndexedDB + SMS fallback are well-structured, but upvote concurrency and external Resend/private-contact error handling have confirmed gaps.
- **Database Integrity:** Strong SQL `CHECK` constraints and RLS definitions in migrations, **unverified** against a live Postgres test runner.
- **Integration Coverage:** **Low** — all API tests mock auth and database layers.
- **Test Completeness:** **47/47** local unit/mocked-API tests pass; **0** live DB/auth integration tests and **0** automated browser E2E tests.
- **Production Readiness:** **Requires P0/P1 remediation** before trusting in an adversarial campus environment.

---

## Top 10 Most Important Remaining Problems (Ranked by Severity)

1. **[Critical — Requires Developer Intervention]** Hardcoded department & Dean passcodes in client-bundled `department.js` (`BUG-01`).
2. **[High — Requires Developer Intervention]** `GET /api/tickets` leaks student PII (`studentName`, `studentEmail`, `studentProfile`) to all authenticated students (`BUG-02`).
3. **[High — Requires Developer Intervention]** Non-atomic `upvote` read-modify-write race condition in `api/tickets.js` (`BUG-03`).
4. **[High — Requires Developer Intervention]** All backend tests mock `verifyFirebaseToken` and `getServiceSupabase`; zero live JWT/RLS/SQL integration tests.
5. **[High — Requires Developer Intervention]** Zero automated browser E2E tests (Playwright/Cypress) for auth, submission, offline sync, and mobile viewports.
6. **[Medium — Requires Developer Intervention]** Missing enum/bounds validation in `PATCH /api/tickets` (`admin_update` and `rate`) (`BUG-04`).
7. **[Medium — Requires Developer Intervention]** Silent failure on `ticket_private_contacts` upsert and unchecked `resp.ok` on Resend API calls in `api/alert.js` (`BUG-05`).
8. **[Medium — Requires Developer Intervention]** In-memory rate limit in `api/alert.js` resets across serverless cold starts.
9. **[Medium — Requires Developer Intervention]** `keywordClassify(null)` throws `TypeError` (`BUG-06`).
10. **[Low — Requires Developer Intervention]** No GitHub Actions CI/CD workflow (`.github/workflows`) to gate pushes and PRs.
