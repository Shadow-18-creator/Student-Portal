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
import smsIntakeHandler from "../api/sms-intake.js";
import announcementsHandler from "../api/announcements.js";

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

  it("returns authenticated tickets on GET /api/tickets without student_phone or other users voted_by", async () => {
    authModule.verifyFirebaseToken.mockResolvedValueOnce({
      uid: "student-1",
      email: "student@college.edu",
    });

    authModule.getServiceSupabase.mockReturnValueOnce({
      from: () => ({
        select: () => ({
          order: async () => ({
            data: [
              {
                id: "TKT-101",
                student_uid: "student-1",
                student_name: "Aarav",
                student_email: "aarav@college.edu",
                student_profile: null,
                query_text: "Wi-Fi down",
                summary: "Wi-Fi down",
                category: "IT",
                severity: "High",
                status: "Open",
                upvotes: 2,
                voted_by: ["student-1", "other-student-uid"],
                remark: "",
                attachment: null,
                rating: null,
                source: "Classifier",
                timeline: [],
                escalated_at: null,
                created_at: "2026-12-14T00:00:00.000Z",
              },
            ],
            error: null,
          }),
        }),
      }),
    });

    const res = createMockRes();
    await ticketsHandler({ method: "GET", headers: {} }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.tickets).toHaveLength(1);
    expect(res.body.tickets[0].studentPhone).toBeUndefined();
    expect(res.body.tickets[0].votedBy).toEqual(["student-1"]);
  });

  it("ignores forged client ticket id, category, and severity on POST /api/tickets", async () => {
    authModule.verifyFirebaseToken.mockResolvedValueOnce({
      uid: "student-1",
      email: "student@college.edu",
    });

    let insertedRow = null;
    const mockSupabase = {
      from(table) {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null }),
              }),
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
    };
    authModule.getServiceSupabase.mockReturnValueOnce(mockSupabase);

    const res = createMockRes();
    await ticketsHandler(
      {
        method: "POST",
        headers: {},
        body: {
          id: "TKT-101",
          category: "IT",
          severity: "Low",
          queryText: "Dead mouse found in hostel mess dinner food!",
        },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.id).not.toBe("TKT-101");
    expect(res.body.id).toMatch(/^TKT-[0-9a-f-]{36}$/i);
    expect(res.body.category).toBe("HOSTEL");
    expect(res.body.severity).toBe("Critical");
    expect(res.body.slaHours).toBe(6);
    expect(insertedRow.id).toBe(res.body.id);
    expect(insertedRow.category).toBe("HOSTEL");
    expect(insertedRow.severity).toBe("Critical");
  });

  it("rejects non-owner DELETE /api/tickets with 403 and notifies assigned department on owner delete", async () => {
    authModule.verifyFirebaseToken
      .mockResolvedValueOnce({
        uid: "student-1",
        email: "student1@college.edu",
      })
      .mockResolvedValueOnce({
        uid: "student-1",
        email: "student1@college.edu",
      });

    let deletedId = "";
    authModule.getServiceSupabase.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: {
                id: "TKT-555",
                student_uid: "other-student",
                student_name: "Other Student",
                category: "IT",
                summary: "Wi-Fi outage",
                query_text: "Wi-Fi down",
              },
              error: null,
            }),
          }),
        }),
      }),
    });

    const resForbidden = createMockRes();
    await ticketsHandler(
      { method: "DELETE", headers: {}, body: { ticketId: "TKT-555" } },
      resForbidden
    );
    expect(resForbidden.statusCode).toBe(403);

    authModule.getServiceSupabase.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: {
                id: "TKT-555",
                student_uid: "student-1",
                student_name: "Devansh Sharma",
                category: "IT",
                summary: "Wi-Fi outage",
                query_text: "Wi-Fi down",
              },
              error: null,
            }),
          }),
        }),
        delete: () => ({
          eq: async (_col, val) => {
            deletedId = val;
            return { error: null };
          },
        }),
      }),
    });

    const resOk = createMockRes();
    await ticketsHandler(
      { method: "DELETE", headers: {}, body: { ticketId: "TKT-555" } },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    expect(resOk.body.ok).toBe(true);
    expect(deletedId).toBe("TKT-555");
    expect(resOk.body.notifiedDept).toBe("IT");
    expect(resOk.body.deptEmail).toBe("it.helpdesk@college.edu");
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

describe("Offline SMS Intake & Student Verification Endpoint (/api/sms-intake)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated GET /api/sms-intake with 401", async () => {
    authModule.verifyFirebaseToken.mockRejectedValueOnce(
      new Error("Missing Authorization Bearer token")
    );
    authModule.getServiceSupabase.mockReturnValueOnce({});
    const res = createMockRes();
    await smsIntakeHandler({ method: "GET", headers: {}, query: {} }, res);
    expect(res.statusCode).toBe(401);
  });

  it("verifies sender phone against student profile, runs AI classifier, and promotes SMS to main ticket", async () => {
    authModule.verifyFirebaseToken.mockResolvedValueOnce({
      uid: "admin-warden-1",
      email: "warden.office@college.edu",
    });

    let insertedTicket = null;
    let updatedInbox = null;
    const mockSupabase = {
      from(table) {
        if (table === "sms_offline_inbox") {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: "SMS-101",
                    department: "HOSTEL",
                    sender_phone: "+91 9876543210",
                    raw_sms: "[SP-SMS|HOSTEL|Critical] Dead mouse in mess dinner",
                    query_text: "Dead mouse in mess dinner",
                    status: "Pending",
                    promoted_ticket_id: null,
                  },
                  error: null,
                }),
              }),
            }),
            update: (patch) => {
              updatedInbox = patch;
              return { eq: async () => ({ error: null }) };
            },
          };
        }
        if (table === "profiles") {
          return {
            select: () => ({
              neq: async () => ({
                data: [
                  {
                    uid: "student-uid-21",
                    college_email: "aarav@college.edu",
                    name: "Aarav Mehta",
                    branch: "CSE",
                    year: "2nd Yr",
                    section: "A",
                    roll_number: "21CSE04",
                    phone_number: "9876543210",
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "tickets") {
          return {
            insert: async (row) => {
              insertedTicket = row;
              return { error: null };
            },
          };
        }
        return { upsert: async () => ({ error: null }) };
      },
    };
    authModule.getServiceSupabase.mockReturnValueOnce(mockSupabase);

    const res = createMockRes();
    await smsIntakeHandler(
      {
        method: "POST",
        headers: {},
        body: {
          action: "promote",
          adminAuth: { deptKey: "HOSTEL", passcode: "HOS813" },
          smsId: "SMS-101",
        },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.category).toBe("HOSTEL");
    expect(res.body.severity).toBe("Critical");
    expect(res.body.matchedProfile.collegeEmail).toBe("aarav@college.edu");
    expect(insertedTicket.student_uid).toBe("student-uid-21");
    expect(insertedTicket.student_email).toBe("aarav@college.edu");
    expect(insertedTicket.student_name).toContain("Aarav Mehta");
    expect(updatedInbox.status).toBe("Promoted");
    expect(updatedInbox.promoted_ticket_id).toBe(res.body.ticketId);
  });

  it("ingests Twilio URL-encoded webhook and raises verified student ticket via raise_from_phone", async () => {
    const origSecret = process.env.SMS_WEBHOOK_SECRET;
    process.env.SMS_WEBHOOK_SECRET = "twilio-test-secret";

    let insertedSms = null;
    const mockSupabaseWebhook = {
      from(table) {
        if (table === "profiles") {
          return {
            select: () => ({
              neq: async () => ({
                data: [
                  {
                    uid: "student-uid-21",
                    college_email: "aarav@college.edu",
                    name: "Aarav Mehta",
                    branch: "CSE",
                    year: "2nd Yr",
                    section: "A",
                    roll_number: "21CSE04",
                    phone_number: "9876543210",
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "sms_offline_inbox") {
          return {
            insert: async (row) => {
              insertedSms = row;
              return { error: null };
            },
          };
        }
        return { upsert: async () => ({ error: null }) };
      },
    };
    authModule.getServiceSupabase.mockReturnValueOnce(mockSupabaseWebhook);

    const resWebhook = createMockRes();
    await smsIntakeHandler(
      {
        method: "POST",
        headers: {},
        query: { secret: "twilio-test-secret" },
        body: "From=%2B919876543210&To=%2B919259053184&Body=%5BSP-SMS%7CHOSTEL%7CHigh%5D+Water+leak+in+Hostel+B",
      },
      resWebhook
    );
    process.env.SMS_WEBHOOK_SECRET = origSecret;

    expect(resWebhook.statusCode).toBe(200);
    expect(insertedSms.department).toBe("HOSTEL");
    expect(insertedSms.matched_uid).toBe("student-uid-21");

    // Now test Admin Query Raiser (raise_from_phone)
    authModule.verifyFirebaseToken.mockResolvedValueOnce({
      uid: "admin-warden-1",
      email: "warden.office@college.edu",
    });

    let raisedTicket = null;
    const mockSupabaseRaiser = {
      from(table) {
        if (table === "profiles") {
          return {
            select: () => ({
              neq: async () => ({
                data: [
                  {
                    uid: "student-uid-21",
                    college_email: "aarav@college.edu",
                    name: "Aarav Mehta",
                    branch: "CSE",
                    year: "2nd Yr",
                    section: "A",
                    roll_number: "21CSE04",
                    phone_number: "9876543210",
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "tickets") {
          return {
            insert: async (row) => {
              raisedTicket = row;
              return { error: null };
            },
          };
        }
        if (table === "sms_offline_inbox") {
          return { update: () => ({ eq: async () => ({ error: null }) }) };
        }
        return { upsert: async () => ({ error: null }) };
      },
    };
    authModule.getServiceSupabase.mockReturnValueOnce(mockSupabaseRaiser);

    const resRaise = createMockRes();
    await smsIntakeHandler(
      {
        method: "POST",
        headers: {},
        body: {
          action: "raise_from_phone",
          adminAuth: { deptKey: "HOSTEL", passcode: "HOS813" },
          senderPhone: "+91 9876543210",
          queryText: "Wi-Fi router down on 3rd floor since yesterday",
          smsId: insertedSms.id,
        },
      },
      resRaise
    );

    expect(resRaise.statusCode).toBe(200);
    expect(resRaise.body.ok).toBe(true);
    expect(resRaise.body.category).toBe("IT");
    expect(resRaise.body.matchedProfile.rollNumber).toBe("21CSE04");
    expect(raisedTicket.student_uid).toBe("student-uid-21");
    expect(raisedTicket.student_email).toBe("aarav@college.edu");
    expect(raisedTicket.remark).toBe("");
    expect(JSON.stringify(raisedTicket.timeline)).not.toContain("9876543210");
  });

  it("logs manual SMS with profile matching and dismisses SMS entries", async () => {
    authModule.verifyFirebaseToken.mockResolvedValue({
      uid: "admin-it-1",
      email: "it.helpdesk@college.edu",
    });

    let dismissedPatch = null;
    const mockSupabase = {
      from(table) {
        if (table === "profiles") {
          return {
            select: () => ({
              neq: async () => ({
                data: [
                  {
                    uid: "student-uid-21",
                    college_email: "aarav@college.edu",
                    name: "Aarav Mehta",
                    branch: "CSE",
                    year: "2nd Yr",
                    section: "A",
                    roll_number: "21CSE04",
                    phone_number: "9876543210",
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "sms_offline_inbox") {
          return {
            insert: async () => ({ error: null }),
            update: (patch) => {
              dismissedPatch = patch;
              return { eq: async () => ({ error: null }) };
            },
          };
        }
        return { upsert: async () => ({ error: null }) };
      },
    };
    authModule.getServiceSupabase.mockReturnValue(mockSupabase);

    const resLog = createMockRes();
    await smsIntakeHandler(
      {
        method: "POST",
        headers: {},
        body: {
          action: "log_manual",
          adminAuth: { deptKey: "IT", passcode: "IT813" },
          senderPhone: "9876543210",
          rawSms: "[SP-SMS|IT|High] Hostel Wi-Fi is down",
        },
      },
      resLog
    );
    expect(resLog.statusCode).toBe(200);
    expect(resLog.body.ok).toBe(true);
    expect(resLog.body.matchedProfile.name).toBe("Aarav Mehta");

    const resDismiss = createMockRes();
    await smsIntakeHandler(
      {
        method: "POST",
        headers: {},
        body: {
          action: "dismiss",
          adminAuth: { deptKey: "IT", passcode: "IT813" },
          smsId: "SMS-101",
        },
      },
      resDismiss
    );
    expect(resDismiss.statusCode).toBe(200);
    expect(dismissedPatch).toEqual({ status: "Dismissed" });
  });
});

describe("Dean Announcements Endpoint (/api/announcements)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-Dean users from posting or deleting announcements with 403", async () => {
    authModule.verifyFirebaseToken.mockResolvedValue({
      uid: "student-1",
      email: "student@college.edu",
    });
    authModule.getServiceSupabase.mockReturnValue({});

    const resPost = createMockRes();
    await announcementsHandler(
      {
        method: "POST",
        headers: {},
        body: {
          title: "Fake Notice",
          message: "Holiday tomorrow",
          adminAuth: { deptKey: "IT", passcode: "IT813" },
        },
      },
      resPost
    );
    expect(resPost.statusCode).toBe(403);

    const resDelete = createMockRes();
    await announcementsHandler(
      {
        method: "DELETE",
        headers: {},
        body: { id: "ANN-1", adminAuth: null },
      },
      resDelete
    );
    expect(resDelete.statusCode).toBe(403);
  });

  it("allows authenticated students to read and Dean to post announcements", async () => {
    authModule.verifyFirebaseToken.mockResolvedValue({
      uid: "dean-1",
      email: "dean.students@college.edu",
    });

    let insertedAnn = null;
    authModule.getServiceSupabase.mockReturnValue({
      from: () => ({
        select: () => ({
          order: () => ({
            limit: async () => ({
              data: [{ id: "ANN-1", title: "Exam Schedule", message: "Starts Monday", priority: "Urgent" }],
              error: null,
            }),
          }),
        }),
        insert: async (row) => {
          insertedAnn = row;
          return { error: null };
        },
      }),
    });

    const resGet = createMockRes();
    await announcementsHandler({ method: "GET", headers: {} }, resGet);
    expect(resGet.statusCode).toBe(200);
    expect(resGet.body.announcements).toHaveLength(1);

    const resPost = createMockRes();
    await announcementsHandler(
      {
        method: "POST",
        headers: {},
        body: {
          title: "Campus Maintenance Window",
          message: "Water supply off 2-4 PM",
          priority: "Urgent",
          adminAuth: { deptKey: "DEAN", passcode: "DEAN813" },
        },
      },
      resPost
    );
    expect(resPost.statusCode).toBe(200);
    expect(resPost.body.ok).toBe(true);
    expect(insertedAnn.id).toMatch(/^ANN-/);
    expect(insertedAnn.priority).toBe("Urgent");
  });
});