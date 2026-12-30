import crypto from "node:crypto";
import { DEPARTMENTS } from "../department.js";
import { getServiceSupabase, verifyFirebaseToken } from "./_auth.js";

const VALID_PRIORITIES = new Set(["General", "Urgent"]);

function isDeanAuthorized(adminAuth) {
  return (
    adminAuth?.deptKey === "DEAN" &&
    Boolean(DEPARTMENTS.DEAN?.passcode) &&
    adminAuth?.passcode === DEPARTMENTS.DEAN.passcode
  );
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return res.status(200).end();
  try {
    await verifyFirebaseToken(req);
  } catch (err) {
    return res.status(401).json({ error: err.message || "Unauthorized" });
  }

  const supabase = getServiceSupabase();

  // Read announcements (all authenticated students & admins)
  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("announcements")
      .select("id, title, message, priority, posted_by, created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, announcements: data || [] });
  }

  // Create announcement (Dean only)
  if (req.method === "POST") {
    const { title, message, priority, postedBy, adminAuth } = req.body || {};
    if (!isDeanAuthorized(adminAuth)) {
      return res
        .status(403)
        .json({ error: "Only the Dean can post announcements" });
    }

    const cleanTitle =
      typeof title === "string" ? title.trim().slice(0, 140) : "";
    const cleanMessage =
      typeof message === "string" ? message.trim().slice(0, 2000) : "";
    if (!cleanTitle || !cleanMessage) {
      return res
        .status(400)
        .json({ error: "Announcement title and message are required" });
    }

    const row = {
      id: `ANN-${crypto.randomUUID()}`,
      title: cleanTitle,
      message: cleanMessage,
      priority: VALID_PRIORITIES.has(priority) ? priority : "General",
      posted_by:
        typeof postedBy === "string" && postedBy.trim()
          ? postedBy.trim().slice(0, 80)
          : DEPARTMENTS.DEAN.pocName || "Dean Office",
      created_at: new Date().toISOString(),
    };

    const { error } = await supabase.from("announcements").insert(row);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, announcement: row });
  }

  // Delete announcement (Dean only)
  if (req.method === "DELETE") {
    const { id, adminAuth } = req.body || {};
    if (!isDeanAuthorized(adminAuth)) {
      return res
        .status(403)
        .json({ error: "Only the Dean can delete announcements" });
    }
    const cleanId = typeof id === "string" ? id.trim() : "";
    if (!cleanId) {
      return res.status(400).json({ error: "Missing announcement id" });
    }

    const { error } = await supabase
      .from("announcements")
      .delete()
      .eq("id", cleanId);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
