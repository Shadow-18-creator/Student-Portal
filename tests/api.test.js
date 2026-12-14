import { describe, it, expect } from "vitest";
import profileHandler from "../api/profile.js";
import ticketsHandler from "../api/tickets.js";
import alertHandler from "../api/alert.js";

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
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

  it("validates /api/alert method and payload", async () => {
    const resGet = createMockRes();
    await alertHandler({ method: "GET", headers: {} }, resGet);
    expect(resGet.statusCode).toBe(405);

    const resBad = createMockRes();
    await alertHandler({ method: "POST", headers: {}, body: {} }, resBad);
    expect(resBad.statusCode).toBe(400);

    const resOk = createMockRes();
    await alertHandler(
      {
        method: "POST",
        headers: {},
        body: { ticketId: "TKT-999", category: "HOSTEL", severity: "Critical", summary: "Test alert" },
      },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    expect(resOk.body.ok).toBe(true);
  });
});