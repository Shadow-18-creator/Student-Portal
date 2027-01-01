import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.TARGET_URL || "http://localhost:4173";

export const options = {
  // Sudden traffic spike test: 0 -> 2,000 VUs in 10s
  stages: [
    { duration: "10s", target: 2000 },
    { duration: "20s", target: 2000 },
    { duration: "10s", target: 0 },
  ],

  // Automatically stop the test if the server breaks under the spike
  thresholds: {
    http_req_failed: [{ threshold: "rate<0.05", abortOnFail: true }],
    http_req_duration: [{ threshold: "p(95)<2000", abortOnFail: true }],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/`);

  check(res, {
    "status is 200": (r) => r.status === 200,
    "contains Student Portal": (r) =>
      typeof r.body === "string" && r.body.includes("Student Portal"),
  });

  sleep(1);
}
