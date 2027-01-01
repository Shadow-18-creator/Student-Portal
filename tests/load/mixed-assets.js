import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.TARGET_URL || "http://127.0.0.1:4173";

export const options = {
  vus: 100,
  duration: "15s",
  thresholds: {
    http_req_failed: [{ threshold: "rate<0.01", abortOnFail: true }],
    http_req_duration: [{ threshold: "p(95)<500", abortOnFail: true }],
  },
};

export default function () {
  const responses = http.batch([
    ["GET", `${BASE_URL}/`],
    ["GET", `${BASE_URL}/robots.txt`],
    ["GET", `${BASE_URL}/sitemap.xml`],
    ["GET", `${BASE_URL}/manifest.webmanifest`],
  ]);

  check(responses[0], { "home 200": (r) => r.status === 200 });
  check(responses[1], { "robots.txt 200": (r) => r.status === 200 });
  check(responses[2], { "sitemap.xml 200": (r) => r.status === 200 });
  check(responses[3], { "manifest 200": (r) => r.status === 200 });

  sleep(0.5);
}
