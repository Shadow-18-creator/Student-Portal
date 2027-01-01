import { describe, it, expect, vi, beforeEach } from "vitest";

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
import announcementsHandler from "../api/announcements.js";
import { keywordClassify } from "../classifier.js";
import { detectEmergencyType } from "../src/utils/emergencyHelplines.js";

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    ended: false,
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
    end() {
      this.ended = true;
      return this;
    },
  };
}

describe("Audit Gap Coverage — Auth, Validation, Failures & Boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAlertRateLimit();
  });

  it("handles OPTIONS CORS preflight cleanly across authenticated endpoints", async () => {
    for (const handler of [
      profileHandler,
      ticketsHandler,
      alertHandler,
      attachmentsHandler,
      announcementsHandler,
    ]) {
      const res = createMockRes();
      await handler({ method: "OPTIONS", headers: {} }, res);
      expect(res.statusCode).toBe(200);
      expect(res.ended).toBe(true);
    }
  });

  it("rejects unsupported HTTP methods with 405 on authenticated endpoints", async () => {
    authModule.verifyFirebaseToken.mockResolvedValue({ uid: "u1", email: "u1@college.edu" });
    authModule.getServiceSupabase.mockReturnValue({});

    for (const [handler, method] of [
      [profileHandler, "DELETE"],
      [ticketsHandler, "PUT"],
      [alertHandler, "GET"],
      [attachmentsHandler, "GET"],
      [announcementsHandler, "PATCH"],
    ]) {
      const res = createMockRes();
      await handler({ method, headers: {} }, res);
      expect(res.statusCode).toBe(405);
    }
  });

  it("sanitizes path-traversal and non-image dataUrl attachments and truncates >2000-char queries", async () => {
    authModule.verifyFirebaseToken.mockResolvedValueOnce({
      uid: "student-1",
      email: "student@college.edu",
    });

    let insertedRow = null;
    authModule.getServiceSupabase.mockReturnValueOnce({
      from(table) {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null }) }),
            }),
          };
        }
        if (table === "tickets") {
          return {
            insert: async (row) => {
              insertedRow = row;
              return { error: null };
            },
          };
        }
        return { upsert: async () => ({ error: null }) };
      },
    });

    const longText = "Wi-Fi is down ".repeat(300); // > 2000 chars
    const res = createMockRes();
    await ticketsHandler(
      {
        method: "POST",
        headers: {},
        body: {
          queryText: longText,
          attachment: {
            name: "payload.html",
            storagePath: "../../etc/passwd",
            dataUrl: "data:text/html,<script>alert(1)</script>",
          },
        },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(insertedRow.query_text.length).toBe(2000);
    expect(insertedRow.attachment).toBeNull();
  });

  it("rejects empty queryText and missing profile fields with 400", async () => {
    authModule.verifyFirebaseToken.mockResolvedValue({
      uid: "student-1",
      email: "student@college.edu",
    });
    authModule.getServiceSupabase.mockReturnValue({});

    const ticketRes = createMockRes();
    await ticketsHandler({ method: "POST", headers: {}, body: { queryText: "   " } }, ticketRes);
    expect(ticketRes.statusCode).toBe(400);

    const profRes = createMockRes();
    await profileHandler({ method: "POST", headers: {}, body: { name: "Only Name" } }, profRes);
    expect(profRes.statusCode).toBe(400);
  });

  it("rejects non-owner ticket rating with 403 and unsupported PATCH actions with 400", async () => {
    authModule.verifyFirebaseToken.mockResolvedValue({
      uid: "attacker-uid",
      email: "attacker@college.edu",
    });
    authModule.getServiceSupabase.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: { id: "TKT-1", student_uid: "owner-uid", category: "IT" },
              error: null,
            }),
          }),
        }),
      }),
    });

    const rateRes = createMockRes();
    await ticketsHandler(
      { method: "PATCH", headers: {}, body: { action: "rate", ticketId: "TKT-1", updates: { rating: 1 } } },
      rateRes
    );
    expect(rateRes.statusCode).toBe(403);

    const badActionRes = createMockRes();
    await ticketsHandler(
      { method: "PATCH", headers: {}, body: { action: "hack", ticketId: "TKT-1" } },
      badActionRes
    );
    expect(badActionRes.statusCode).toBe(400);
  });

  it("propagates Supabase DB errors with 500 instead of masking failures", async () => {
    authModule.verifyFirebaseToken.mockResolvedValueOnce({ uid: "u1", email: "u1@college.edu" });
    authModule.getServiceSupabase.mockReturnValueOnce({
      from: () => ({
        select: () => ({
          order: async () => ({ data: null, error: { message: "DB connection refused" } }),
        }),
      }),
    });

    const res = createMockRes();
    await ticketsHandler({ method: "GET", headers: {} }, res);
    expect(res.statusCode).toBe(500);
    expect(res.body.error).toContain("DB connection refused");
  });

  it("handles empty, null, and 5000-char inputs safely in classifier and emergency detector", () => {
    expect(() => keywordClassify("")).not.toThrow();
    // Confirmed Defect BUG-09: keywordClassify(null) throws TypeError (no String(text || "") guard)
    expect(() => keywordClassify(null)).toThrow(TypeError);
    expect(detectEmergencyType("")).toBeNull();
    expect(detectEmergencyType(null)).toBeNull();

    const start = Date.now();
    const res = keywordClassify("no fire no blood ".repeat(300));
    expect(Date.now() - start).toBeLessThan(200);
    expect(res.category).toBeTruthy();
  });

  it("fails closed on /api/escalate-sla when CRON_SECRET is missing", async () => {
    const prev = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      const res = createMockRes();
      await escalateSlaHandler({ method: "GET", headers: {} }, res);
      expect(res.statusCode).toBe(500);
      expect(res.body.ok).toBe(false);
    } finally {
      if (prev !== undefined) process.env.CRON_SECRET = prev;
    }
  });
});
