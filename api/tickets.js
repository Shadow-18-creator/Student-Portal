import crypto from "node:crypto";
import { DEPARTMENTS } from "../department.js";
import { classifyQuery } from "../classifier.js";
import { getServiceSupabase, verifyFirebaseToken } from "./_auth.js";

const VALID_CATEGORIES = new Set(Object.keys(DEPARTMENTS));
const VALID_SEVERITIES = new Set(["Low", "Medium", "High", "Critical"]);
const TICKET_ATTACHMENT_PATH_RE = /^TKT-[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/;

function sanitizeAttachment(att) {
  if (!att || typeof att !== "object") return null;
  const name = typeof att.name === "string" ? att.name.slice(0, 180) : "";
  const storagePath =
    typeof att.storagePath === "string" &&
    !att.storagePath.includes("..") &&
    TICKET_ATTACHMENT_PATH_RE.test(att.storagePath)
      ? att.storagePath
      : "";
  const dataUrl =
    typeof att.dataUrl === "string" && att.dataUrl.startsWith("data:image/")
      ? att.dataUrl
      : "";
  if (!storagePath && !dataUrl) return null;
  return { name, dataUrl, storagePath };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return res.status(200).end();
  let verified;
  try {
    verified = await verifyFirebaseToken(req);
  } catch (err) {
    return res.status(401).json({ error: err.message || "Unauthorized" });
  }

  const supabase = getServiceSupabase();

  // Read Tickets (authenticated via Firebase JWT; excludes legacy student_phone & raw voted_by)
  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("tickets")
      .select(
        "id, student_uid, student_name, student_email, student_profile, query_text, summary, category, severity, status, upvotes, voted_by, remark, attachment, rating, source, timeline, escalated_at, created_at"
      )
      .order("created_at", { ascending: false });
    if (error) return res.status(500).json({ error: error.message });

    const tickets = (data || []).map((row) => {
      const votedBy = Array.isArray(row.voted_by) ? row.voted_by : [];
      return {
        id: row.id,
        studentUid: row.student_uid || "",
        studentName: row.student_name || "",
        studentEmail: row.student_email || "",
        studentProfile: row.student_profile || null,
        queryText: row.query_text,
        summary: row.summary,
        category: row.category,
        severity: row.severity,
        status: row.status,
        upvotes: row.upvotes ?? 0,
        votedBy: votedBy.includes(verified.uid) ? [verified.uid] : [],
        remark: row.remark || "",
        attachment: row.attachment || null,
        rating: row.rating ?? undefined,
        source: row.source || "Classifier",
        timeline: Array.isArray(row.timeline) ? row.timeline : [],
        escalatedAt: row.escalated_at || null,
        createdAt: row.created_at,
      };
    });

    return res.status(200).json({ ok: true, tickets });
  }

  // Create Ticket (server generates ID & derives category, severity, SLA via classifier)
  if (req.method === "POST") {
    const t = req.body || {};
    const queryText =
      typeof t.queryText === "string" ? t.queryText.trim().slice(0, 2000) : "";
    if (!queryText) {
      return res.status(400).json({ error: "Missing required queryText" });
    }

    const classification = await classifyQuery(queryText);
    const category = VALID_CATEGORIES.has(classification?.category)
      ? classification.category
      : "MAINTENANCE";
    const severity = VALID_SEVERITIES.has(classification?.severity)
      ? classification.severity
      : "Medium";
    const slaHours = DEPARTMENTS[category]?.slaHours ?? 24;
    const summary = String(classification?.summary || queryText).slice(0, 120);
    const source = String(classification?.source || "Smart Rule Engine");
    const serverTicketId = `TKT-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();

    const { data: prof } = await supabase
      .from("profiles")
      .select("*")
      .eq("uid", verified.uid)
      .maybeSingle();

    const row = {
      id: serverTicketId,
      student_uid: verified.uid,
      student_name: prof
        ? `${prof.name} (${prof.year} ${prof.branch} · ${prof.section}, Roll: ${prof.roll_number})`
        : String(t.studentName || verified.email || "Student"),
      student_email: prof?.college_email || verified.email || "",
      student_profile: prof
        ? {
            name: prof.name,
            collegeEmail: prof.college_email,
            branch: prof.branch,
            year: prof.year,
            section: prof.section,
            rollNumber: prof.roll_number,
            phoneNumber: "",
          }
        : null,
      query_text: queryText,
      summary,
      category,
      severity,
      status: "Open",
      upvotes: 0,
      voted_by: [],
      remark: "",
      attachment: sanitizeAttachment(t.attachment),
      rating: null,
      source,
      timeline: [
        {
          action: `Ticket created & routed to ${category} (SLA: ${slaHours}h)`,
          at: createdAt,
        },
      ],
      created_at: createdAt,
    };

    const { error } = await supabase.from("tickets").insert(row);
    if (error) return res.status(500).json({ error: error.message });

    const phone = prof?.phone_number || t.studentPhone || "";
    if (phone) {
      await supabase.from("ticket_private_contacts").upsert(
        {
          ticket_id: row.id,
          student_phone: String(phone).slice(0, 30),
        },
        { onConflict: "ticket_id" }
      );
    }

    return res.status(200).json({
      ok: true,
      id: row.id,
      category: row.category,
      severity: row.severity,
      slaHours,
      summary: row.summary,
      source: row.source,
      emergencyType: classification?.emergencyType || null,
      createdAt: row.created_at,
    });
  }

  // Update Ticket / Toggle Vote / Rate
  if (req.method === "PATCH") {
    const { action, ticketId, updates, adminAuth } = req.body || {};
    if (!ticketId) {
      return res.status(400).json({ error: "Missing ticketId" });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from("tickets")
      .select("*")
      .eq("id", ticketId)
      .single();
    if (fetchErr || !existing) {
      return res.status(404).json({ error: "Ticket not found" });
    }

    if (action === "upvote") {
      const votedBy = Array.isArray(existing.voted_by) ? existing.voted_by : [];
      const alreadyVoted = votedBy.includes(verified.uid);
      const nextVotedBy = alreadyVoted
        ? votedBy.filter((id) => id !== verified.uid)
        : [...votedBy, verified.uid];
      const nextUpvotes = alreadyVoted
        ? Math.max(0, (existing.upvotes ?? 0) - 1)
        : (existing.upvotes ?? 0) + 1;

      const { error } = await supabase
        .from("tickets")
        .update({ upvotes: nextUpvotes, voted_by: nextVotedBy })
        .eq("id", ticketId);
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ ok: true, upvotes: nextUpvotes });
    }

    if (action === "rate") {
      if (existing.student_uid !== verified.uid) {
        return res
          .status(403)
          .json({ error: "Only the ticket creator can rate resolution" });
      }
      const patch = {};
      if (typeof updates?.rating === "number") patch.rating = updates.rating;
      if (Array.isArray(updates?.timeline)) patch.timeline = updates.timeline;
      const { error } = await supabase
        .from("tickets")
        .update(patch)
        .eq("id", ticketId);
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ ok: true });
    }

    if (action === "admin_update") {
      const deptKey = adminAuth?.deptKey;
      const passcode = adminAuth?.passcode;
      const isDeanValid =
        deptKey === "DEAN" && passcode === DEPARTMENTS.DEAN?.passcode;
      const isDeptValid =
        deptKey === existing.category &&
        passcode === DEPARTMENTS[deptKey]?.passcode;

      if (!isDeanValid && !isDeptValid) {
        return res
          .status(403)
          .json({ error: "Invalid department passcode authorization" });
      }

      const patch = {};
      if ("status" in (updates || {})) patch.status = updates.status;
      if ("severity" in (updates || {})) patch.severity = updates.severity;
      if ("category" in (updates || {})) patch.category = updates.category;
      if ("remark" in (updates || {})) patch.remark = updates.remark;
      if ("source" in (updates || {})) patch.source = updates.source;
      if ("timeline" in (updates || {})) patch.timeline = updates.timeline;

      const { error } = await supabase
        .from("tickets")
        .update(patch)
        .eq("id", ticketId);
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "Unsupported action" });
  }

  // Delete Ticket (owner-only) & notify assigned department
  if (req.method === "DELETE") {
    const ticketId = String(
      req.body?.ticketId || req.query?.ticketId || ""
    ).trim();
    if (!ticketId) {
      return res.status(400).json({ error: "Missing ticketId" });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from("tickets")
      .select("*")
      .eq("id", ticketId)
      .single();
    if (fetchErr || !existing) {
      return res.status(404).json({ error: "Ticket not found" });
    }

    if (existing.student_uid !== verified.uid) {
      return res
        .status(403)
        .json({ error: "Only the student who raised this query can delete it" });
    }

    const { error: delErr } = await supabase
      .from("tickets")
      .delete()
      .eq("id", ticketId);
    if (delErr) return res.status(500).json({ error: delErr.message });

    const dept = DEPARTMENTS[existing.category] || null;
    const deptName = dept?.name || existing.category || "Assigned Department";
    const deptEmail = dept?.email || "";
    const resendKey = process.env.RESEND_API_KEY;
    let notifyMode = "logged";

    if (resendKey && deptEmail) {
      try {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: "Student Portal <alerts@resend.dev>",
            to: [deptEmail],
            subject: `[Query Withdrawn] ${ticketId}: ${existing.summary}`,
            text: `Student Withdrawal Notice\n\nA student has deleted/withdrawn their past query from the board.\n\nTicket ID: ${ticketId}\nAssigned Department: ${deptName}\nStudent: ${existing.student_name || verified.email || "Student"}\nSummary: ${existing.summary}\nOriginal Query: ${existing.query_text}\n`,
          }),
        });
        notifyMode = "email";
      } catch {
        // Deletion already succeeded; keep logged fallback
      }
    }

    console.log("[DEPARTMENT WITHDRAWAL NOTICE]", {
      ticketId,
      department: existing.category,
      deptName,
      deptEmail,
      studentUid: verified.uid,
      summary: existing.summary,
    });

    return res.status(200).json({
      ok: true,
      id: ticketId,
      notifiedDept: existing.category,
      deptName,
      deptEmail,
      mode: notifyMode,
    });
  }

  return res.status(405).json({ error: "Method not allowed" });
}