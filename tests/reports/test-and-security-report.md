# Automated Test, Security & Build Report

## 1. Vitest Unit, API & Security Suite
Test files under `tests/`:
- `tests/classifier.test.js` — AI/offline classifier routing & severity rules (`6` tests)
- `tests/utils.test.js` — Leaderboard, SLA, duplicate detection, offline SMS, `apiUrl` native resolution, and emergency helpline detection (`9` tests)
- `tests/api.test.js` — API authorization, ticket creation/deletion, alert rate-limiting, and SMS intake webhook verification (`20` tests)
- `tests/security.test.js` — Constant-time passcode checks (`safeEqualSecret`, `verifyDeptPasscode`), `vercel.json` security/CORS headers, and SEO (`robots.txt`, `sitemap.xml`, `index.html`) checks (`4` tests)

## 2. Dependency Security Audit (`npm audit --omit=dev`)
- **Production runtime dependencies:** `0` vulnerabilities found.
- **Passcode & HTTP hardening:**
  - Constant-time secret/passcode comparison via `crypto.timingSafeEqual` in `api/_auth.js`.
  - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) configured in `vercel.json`.

## 3. Android APK Build (Capacitor)
- **Output:** `android/app/build/outputs/apk/debug/app-debug.apk` (`4.98 MB` / `5,224,224` bytes)
- **Status:** Built cleanly with Gradle `9.8.2` (`BUILD SUCCESSFUL`).
