# Grafana k6 Spike / Crash Test Report

- **Date:** 2026-12-31
- **Tool:** Grafana `k6 v2.4.0` (`windows/amd64`)
- **Script:** [tests/load/crashtest.js](../load/crashtest.js)
- **Target:** Local Vite production preview server (`http://127.0.0.1:4173/`)

## Test Profile (Sudden Traffic Spike)
- Stage 1: `0 → 2,000 VUs` in `10s`
- Stage 2: Sustain `2,000 VUs` for `20s`
- Stage 3: Ramp down `2,000 → 0 VUs` in `10s`
- Total duration: `40.9s`

## Thresholds (`abortOnFail: true`)
| Metric | Threshold | Measured Result | Status |
|---|---|---|---|
| `http_req_failed` | `rate < 0.05` | `0.00%` (`0 / 54,476`) | PASSED |
| `http_req_duration` | `p(95) < 2000ms` | `437.39ms` | PASSED |

## Detailed Metrics
- **Total HTTP Requests (`http_reqs`):** `54,476` (`1,331.57 req/s`)
- **Checks (`status is 200`, `contains Student Portal`):** `108,952 / 108,952` (`100.00%` passed)
- **Latency (`http_req_duration`):**
  - `avg`: `114.74ms`
  - `min`: `0s`
  - `med`: `59.48ms`
  - `p(90)`: `333.84ms`
  - `p(95)`: `437.39ms`
  - `max`: `750.08ms`
- **Virtual Users:** `min = 43`, `max = 2,000`
- **Network Transfer:** `211 MB` received (`5.2 MB/s`), `3.8 MB` sent (`93 kB/s`)

## How to Re-Run Locally
```powershell
npx vite preview --host 127.0.0.1 --port 4173 --strictPort
k6 run -e TARGET_URL=http://127.0.0.1:4173 tests/load/crashtest.js
```
