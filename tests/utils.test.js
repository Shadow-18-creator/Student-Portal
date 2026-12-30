import { describe, it, expect } from "vitest";
import { DEPARTMENTS } from "../department.js";
import { rankByUpvotes, rankByCriticality } from "../src/utils/leaderboard.js";
import { getSlaStatus } from "../src/utils/sla.js";
import { findSimilarTickets } from "../src/utils/duplicateCheck.js";
import {
  buildSmsHref,
  formatOfflineSmsBody,
  normalizePhoneDigits,
  parseOfflineSms,
} from "../src/utils/smsOffline.js";
import { apiUrl } from "../src/utils/apiBase.js";
import {
  detectEmergencyType,
  EMERGENCY_GROUPS,
} from "../src/utils/emergencyHelplines.js";

describe("Leaderboard, SLA, and Duplicate Detection", () => {
  const now = Date.now();
  const sampleTickets = [
    {
      id: "TKT-1",
      category: "EXAM",
      severity: "Critical",
      status: "Open",
      upvotes: 2,
      summary: "Wrong subject code on exam hall ticket",
      queryText: "Exam starts tomorrow",
      createdAt: new Date(now - 5 * 3600 * 1000).toISOString(),
    },
    {
      id: "TKT-2",
      category: "HOSTEL",
      severity: "High",
      status: "Open",
      upvotes: 40,
      summary: "Mess food quality issue",
      queryText: "Rotis undercooked",
      createdAt: new Date(now - 1 * 3600 * 1000).toISOString(),
    },
    {
      id: "TKT-3",
      category: "IT",
      severity: "Critical",
      status: "Resolved",
      upvotes: 50,
      summary: "Resolved Wi-Fi outage",
      queryText: "Fixed",
      createdAt: new Date(now - 2 * 3600 * 1000).toISOString(),
    },
  ];

  it("ranks Most Upvoted descending by upvotes", () => {
    const ranked = rankByUpvotes(sampleTickets);
    expect(ranked.map((t) => t.id)).toEqual(["TKT-3", "TKT-2", "TKT-1"]);
  });

  it("ranks Most Critical with unresolved Critical issues ahead of popular High or Resolved issues", () => {
    const ranked = rankByCriticality(sampleTickets);
    expect(ranked[0].id).toBe("TKT-1");
    expect(ranked[ranked.length - 1].id).toBe("TKT-3");
  });

  it("detects SLA breach when age exceeds department slaHours", () => {
    const sla = getSlaStatus(sampleTickets[0], now); // EXAM slaHours = 4, age = 5h
    expect(sla.isBreached).toBe(true);
    expect(sla.label).toContain("Overdue");
  });

  it("detects duplicate active tickets from shared keywords", () => {
    const dupes = findSimilarTickets("Wrong subject code in my hall ticket", sampleTickets);
    expect(dupes.length).toBeGreaterThan(0);
    expect(dupes[0].id).toBe("TKT-1");
  });

  it("formats, builds href, and parses offline SMS payloads cleanly", () => {
    expect(normalizePhoneDigits("+91 98765-43210")).toBe("9876543210");
    const body = formatOfflineSmsBody({
      category: "HOSTEL",
      severity: "Critical",
      studentName: "Aarav Mehta",
      rollNumber: "21CSE04",
      phoneNumber: "+919876543210",
      queryText: "Dead mouse found in hostel mess food",
    });
    expect(body).toContain("[SP-SMS|HOSTEL|Critical]");
    const href = buildSmsHref("+911800110002", body);
    expect(href.startsWith("sms:+911800110002?body=")).toBe(true);

    const parsed = parseOfflineSms(body);
    expect(parsed.offlineCategory).toBe("HOSTEL");
    expect(parsed.offlineSeverity).toBe("Critical");
    expect(parsed.queryText).toBe("Dead mouse found in hostel mess food");
  });

  it("ensures every department has required POC, email, pocPhone, passcode, and slaHours", () => {
    for (const key of [
      "IT",
      "HOSTEL",
      "EXAM",
      "MAINTENANCE",
      "DISCIPLINARY",
      "MEDICAL",
      "DEAN",
    ]) {
      const dept = DEPARTMENTS[key];
      expect(dept).toBeDefined();
      expect(dept.pocName).toBeTruthy();
      expect(dept.email).toContain("@college.edu");
      expect(dept.pocPhone).toBe("+919259053184");
      expect(dept.passcode).toBeTruthy();
      expect(dept.slaHours).toBeGreaterThan(0);
    }
  });

  it("resolves apiUrl for web vs native Capacitor Android shell", () => {
    expect(apiUrl("/api/tickets")).toBe("/api/tickets");
    expect(apiUrl("https://example.com/test")).toBe("https://example.com/test");

    const prevWindow = globalThis.window;
    globalThis.window = {
      Capacitor: { isNativePlatform: () => true },
    };
    try {
      expect(apiUrl("/api/tickets")).toBe(
        "https://student-query-portal-three.vercel.app/api/tickets"
      );
      expect(apiUrl("https://example.com/test")).toBe(
        "https://example.com/test"
      );
    } finally {
      if (prevWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = prevWindow;
      }
    }
  });

  it("detects MEDICAL, FIRE, and POLICE emergencies with negation handling", () => {
    expect(detectEmergencyType("Student bone got broken near hostel")).toBe(
      "MEDICAL"
    );
    expect(detectEmergencyType("Friend haddi toot gayi")).toBe("MEDICAL");
    expect(detectEmergencyType("Electrical short circuit and smoke")).toBe(
      "FIRE"
    );
    expect(detectEmergencyType("Senior ragging and assault in block B")).toBe(
      "POLICE"
    );
    expect(detectEmergencyType("There is no fire or smoke here")).toBeNull();
    expect(EMERGENCY_GROUPS.MEDICAL.local[0].number).toBe("+91-9259053184");
    expect(EMERGENCY_GROUPS.FIRE.tollFree[0].number).toBe("101");
  });

  it("handles empty or malformed offline SMS inputs safely", () => {
    expect(buildSmsHref("", "hello")).toBe("");
    expect(normalizePhoneDigits("")).toBe("");
    expect(parseOfflineSms("Plain complaint without header")).toEqual({
      offlineCategory: "",
      offlineSeverity: "Medium",
      queryText: "Plain complaint without header",
    });
  });
});