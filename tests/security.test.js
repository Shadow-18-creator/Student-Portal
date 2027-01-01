import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { DEPARTMENTS } from "../department.js";
import { safeEqualSecret, verifyDeptPasscode } from "../api/_auth.js";

const ROOT = process.cwd();

describe("Security Hardening & SEO Configuration", () => {
  it("verifies secrets in constant time via safeEqualSecret", () => {
    expect(safeEqualSecret("DEAN813", "DEAN813")).toBe(true);
    expect(safeEqualSecret("DEAN813", "DEAN814")).toBe(false);
    expect(safeEqualSecret("DEAN813", "DEAN8130")).toBe(false);
    expect(safeEqualSecret("", "DEAN813")).toBe(false);
    expect(safeEqualSecret("DEAN813", null)).toBe(false);
  });

  it("validates department passcodes via verifyDeptPasscode", () => {
    expect(verifyDeptPasscode("DEAN", DEPARTMENTS.DEAN.passcode, DEPARTMENTS)).toBe(true);
    expect(verifyDeptPasscode("IT", DEPARTMENTS.IT.passcode, DEPARTMENTS)).toBe(true);
    expect(verifyDeptPasscode("MEDICAL", DEPARTMENTS.MEDICAL.passcode, DEPARTMENTS)).toBe(true);
    expect(verifyDeptPasscode("IT", DEPARTMENTS.DEAN.passcode, DEPARTMENTS)).toBe(false);
    expect(verifyDeptPasscode("UNKNOWN", "1234", DEPARTMENTS)).toBe(false);
  });

  it("configures HTTP security and CORS headers in vercel.json", () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
    const globalRule = vercel.headers.find((h) => h.source === "/(.*)");
    expect(globalRule).toBeDefined();

    const headerMap = Object.fromEntries(globalRule.headers.map((h) => [h.key, h.value]));
    expect(headerMap["X-Content-Type-Options"]).toBe("nosniff");
    expect(headerMap["X-Frame-Options"]).toBe("DENY");
    expect(headerMap["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headerMap["Permissions-Policy"]).toContain("camera=()");

    const apiRule = vercel.headers.find((h) => h.source === "/api/(.*)");
    expect(apiRule).toBeDefined();
  });

  it("includes robots.txt, sitemap.xml, and SEO metadata in index.html", () => {
    const robots = fs.readFileSync(path.join(ROOT, "public", "robots.txt"), "utf8");
    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Disallow: /api/");
    expect(robots).toContain("Sitemap: https://student-query-portal-three.vercel.app/sitemap.xml");

    const sitemap = fs.readFileSync(path.join(ROOT, "public", "sitemap.xml"), "utf8");
    expect(sitemap).toContain("<loc>https://student-query-portal-three.vercel.app/</loc>");

    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    expect(html).toContain('name="description"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('type="application/ld+json"');
  });
});
