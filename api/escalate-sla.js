import crypto from "node:crypto";

function secretsMatch(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res
      .status(500)
      .json({ ok: false, error: "CRON_SECRET is not configured" });
  }

  const authHeader = req.headers?.authorization || "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const cronHeader = req.headers?.["x-cron-secret"] || "";
  const providedSecret = bearerToken || String(cronHeader).trim();

  if (!providedSecret || !secretsMatch(providedSecret, cronSecret)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const url = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return res.status(500).json({
      ok: false,
      error: "Server Supabase credentials are not configured",
    });
  }

  try {
    const resp = await fetch(`${url}/rest/v1/rpc/escalate_overdue_tickets`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: "{}",
    });
    const payload = await resp.json().catch(() => null);
    if (!resp.ok) {
      const status = resp.status >= 400 ? resp.status : 502;
      return res.status(status).json({
        ok: false,
        error:
          payload?.message ||
          payload?.error ||
          `Supabase RPC failed with status ${resp.status}`,
      });
    }
    return res.status(200).json({ ok: true, escalated: payload });
  } catch (err) {
    return res
      .status(500)
      .json({ ok: false, error: err.message || "Internal server error" });
  }
}