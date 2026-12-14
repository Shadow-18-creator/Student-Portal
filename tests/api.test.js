import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../api/_auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    verifyFirebaseToken: vi.fn((req) => actual.verifyFirebaseToken(req)),
    getServiceSupabase: vi.fn(() => actual.getServiceSupabase()),
  };
});

import * as authModule from "../api/_auth.js";
import profileHandler from "../api/profile.js";
import ticketsHandler from "../api/tickets.js";
import alertHandler, { resetAlertRateLimit } from "../api/alert.js";
import escalateSlaHandler from "../api/escalate-sla.js";
import attachmentsHandler from "../api/attachments.js";

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("API Endpoint Authorization & Validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAlertRateLimit();
  });

  it("rejects unauthenticated GET /api/profile with 401", async () => {
    const req = { method: "GET", headers: {} };
    const res = createMockRes();
    await profileHandler(req, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toContain("Missing Authorization");
  });

  it("rejects unauthenticated POST /api/tickets with 401", async () => {
    const req = { method: "POST", headers: {}, body: {} };
    const res = createMockRes();
    await ticketsHandler(req, res);
    expect(res.statusCode).toBe(401);
  });

  it("rejects unauthenticated POST /api/alert with 401", async () => {
    const req = { method: "POST", headers: {}, body: {} };
    const res = createMockRes();
    await alertHandler(req, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toContain("Missing Authorization");
  });

  it("validates /api/alert method, payload, and pocEmail allowlist", async () => {
    authModule.verifyFirebaseToken.mockResolvedValue({
      uid: "test-student-1",
      email: "student@college.edu",
    });

    const resGet = createMockRes();
    await alertHandler({ method: "GET", headers: {} }, resGet);
    expect(resGet.statusCode).toBe(405);

    const resBad = createMockRes();
    await alertHandler({ method: "POST", headers: {}, body: {} }, resBad);
    expect(resBad.statusCode).toBe(400);

    const resBadEmail = createMockRes();
    await alertHandler(
      {
        method: "POST",
        headers: {},
        body: {
          ticketId: "TKT-998",
          category: "HOSTEL",
          severity: "Critical",
          summary: "Test alert",
          pocEmail: "attacker@evil.com",
        },
      },
      resBadEmail
    );
    expect(resBadEmail.statusCode).toBe(400);
    expect(resBadEmail.body.error).toContain("Invalid pocEmail");

    const resOk = createMockRes();
    await alertHandler(
      {
        method: "POST",
        headers: {},
        body: {
          ticketId: "TKT-999",
          category: "HOSTEL",
          severity: "Critical",
          summary: "Test alert",
          pocEmail: "warden.office@college.edu",
        },
      },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    expect(resOk.body.ok).toBe(true);
  });

  it("rate limits /api/alert after 5 requests per user", async () => {
    authModule.verifyFirebaseToken.mockResolvedValue({
      uid: "rate-limit-user",
      email: "student@college.edu",
    });

    for (let i = 0; i < 5; i++) {
      const res = createMockRes();
      await alertHandler(
        {
          method: "POST",
          headers: {},
          body: {
            ticketId: `TKT-${i}`,
            category: "IT",
            severity: "Critical",
            summary: "Urgent outage",
          },
        },
        res
      );
      expect(res.statusCode).toBe(200);
    }

    const resLimited = createMockRes();
    await alertHandler(
      {
        method: "POST",
        headers: {},
        body: {
          ticketId: "TKT-6",
          category: "IT",
          severity: "Critical",
          summary: "Urgent outage",
        },
      },
      resLimited
    );
    expect(resLimited.statusCode).toBe(429);
    expect(resLimited.headers["Retry-After"]).toBeDefined();
  });
});

describe("SLA Escalation Cron Endpoint (/api/escalate-sla)", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test-cron-secret";
    process.env.VITE_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  it("rejects missing or invalid cron secret with 401", async () => {
    const resMissing = createMockRes();
    await escalateSlaHandler({ method: "POST", headers: {} }, resMissing);
    expect(resMissing.statusCode).toBe(401);
    expect(resMissing.body).toEqual({ ok: false, error: "Unauthorized" });

    const resWrong = createMockRes();
    await escalateSlaHandler(
      { method: "POST", headers: { "x-cron-secret": "wrong-secret" } },
      resWrong
    );
    expect(resWrong.statusCode).toBe(401);
    expect(resWrong.body).toEqual({ ok: false, error: "Unauthorized" });
  });

  it("uses SUPABASE_SERVICE_ROLE_KEY and propagates failure status when resp.ok is false", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: "RPC execution error" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = createMockRes();
    await escalateSlaHandler(
      { method: "POST", headers: { "x-cron-secret": "test-cron-secret" } },
      res
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.apikey).toBe("test-service-role-key");
    expect(init.headers.Authorization).toBe("Bearer test-service-role-key");
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ ok: false, error: "RPC execution error" });
  });

  it("returns { ok: true, escalated } when authorized and resp.ok is true", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ["TKT-101"],
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = createMockRes();
    await escalateSlaHandler(
      {
        method: "GET",
        headers: { authorization: "Bearer test-cron-secret" },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, escalated: ["TKT-101"] });
  });
});

describe("Private Attachment Signed URL Endpoint (/api/attachments)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    authModule.verifyFirebaseToken.mockRejectedValueOnce(
      new Error("Missing Authorization Bearer token")
    );
    const res = createMockRes();
    await attachmentsHandler({ method: "POST", headers: {}, body: { path: "TKT-101/photo.png" } }, res);
    expect(res.statusCode).toBe(401);
  });

  it("rejects invalid or path-traversal storage paths with 400", async () => {
    authModule.verifyFirebaseToken.mockResolvedValueOnce({
      uid: "student-1",
      email: "student@college.edu",
    });
    authModule.getServiceSupabase.mockReturnValueOnce({});

    const resTraversal = createMockRes();
    await attachmentsHandler(
      {
        method: "POST",
        headers: {},
        body: { path: "../secret/file.png" },
      },
      resTraversal
    );
    expect(resTraversal.statusCode).toBe(400);
    expect(resTraversal.body.error).toContain("Invalid attachment storagePath");
  });

  it("returns short-lived signedUrl for authenticated valid ticket attachment path", async () => {
    authModule.verifyFirebaseToken.mockResolvedValueOnce({
      uid: "student-1",
      email: "student@college.edu",
    });
    const createSignedUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: "https://example.supabase.co/storage/v1/object/sign/ticket-attachments/TKT-101/photo.png?token=abc" },
      error: null,
    });
    authModule.getServiceSupabase.mockReturnValueOnce({
      storage: {
        from: () => ({ createSignedUrl }),
      },
    });

    const res = createMockRes();
    await attachmentsHandler(
      {
        method: "POST",
        headers: {},
        body: { path: "TKT-101/photo.png" },
      },
      res
    );

    expect(createSignedUrl).toHaveBeenCalledWith("TKT-101/photo.png", 300);
    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.signedUrl).toContain("token=abc");
    expect(res.body.expiresIn).toBe(300);
  });
});