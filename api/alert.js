import { DEPARTMENTS } from "../department.js";
import { verifyFirebaseToken } from "./_auth.js";

const ALLOWED_POC_EMAILS = new Set(
  Object.values(DEPARTMENTS)
    .map((dept) => dept?.email?.trim().toLowerCase())
    .filter(Boolean)
);

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const rateLimitStore = new Map();

export function resetAlertRateLimit() {
  rateLimitStore.clear();
}

function checkRateLimit(key) {
  const now = Date.now();
  const entry = rateLimitStore.get(key);

  if (!entry || now >= entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((entry.resetAt - now) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  entry.count += 1;

  // Prune stale entries opportunistically so the map stays bounded
  if (rateLimitStore.size > 1000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (now >= v.resetAt) rateLimitStore.delete(k);
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return res.status(200).end();
  let verified;
  try {
    verified = await verifyFirebaseToken(req);
  } catch (err) {
    return res.status(401).json({ error: err.message || "Unauthorized" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rateLimit = checkRateLimit(verified.uid);
  if (!rateLimit.allowed) {
    res.setHeader?.("Retry-After", String(rateLimit.retryAfterSeconds));
    return res.status(429).json({
      error: "Too many alert requests. Please wait before trying again.",
    });
  }

  const { ticketId, category, severity, summary, pocEmail, emergencyType } =
    req.body || {};

  if (!ticketId || !summary) {
    return res.status(400).json({ error: "Missing ticketId or summary" });
  }

  let targetEmail = "dean.students@college.edu";
  if (pocEmail !== undefined && pocEmail !== null && pocEmail !== "") {
    if (typeof pocEmail !== "string") {
      return res.status(400).json({
        error: "Invalid pocEmail: must match an official department email address",
      });
    }
    const normalizedEmail = pocEmail.trim().toLowerCase();
    if (!ALLOWED_POC_EMAILS.has(normalizedEmail)) {
      return res.status(400).json({
        error: "Invalid pocEmail: must match an official department email address",
      });
    }
    targetEmail = normalizedEmail;
  }

  const resendKey = process.env.RESEND_API_KEY;

  if (resendKey) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendKey}`,
        },
        body: JSON.stringify({
          from: "Student Portal <alerts@resend.dev>",
          to: [targetEmail],
          subject: `[${emergencyType || severity}] ${ticketId}: ${summary}`,
          text: `Urgent Campus Ticket Alert\n\nTicket: ${ticketId}\nDepartment: ${category}\nSeverity: ${severity}\nEmergency Type: ${emergencyType || "None"}\nSummary: ${summary}\n`,
        }),
      });
      const data = await resp.json();
      return res.status(200).json({ ok: true, mode: "email", data });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  console.log("[CRITICAL ALERT]", {
    ticketId,
    category,
    severity,
    emergencyType,
    targetEmail,
    summary,
  });
  return res.status(200).json({
    ok: true,
    mode: "logged",
    note: "Set RESEND_API_KEY in Vercel to dispatch live emails.",
  });
}