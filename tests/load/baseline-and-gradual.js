import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.TARGET_URL || "http://127.0.0.1:4173";

export const options = {
  stages: [
    { duration: "5s", target: 10 },
    { duration: "10s", target: 50 },
    { duration: "10s", target: 250 },
    { duration: "5s", target: 0 },
  ],
  thresholds: {
    http_req_failed: [{ threshold: "rate<0.01", abortOnFail: true }],
    http_req_duration: [{ threshold: "p(95)<500", abortOnFail: true }],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/`);
  check(res, {
    "status is 200": (r) => r.status === 200,
  });
  sleep(0.5);
}
