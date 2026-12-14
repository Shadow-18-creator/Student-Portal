import { DEPARTMENTS } from "../department.js";
import { getServiceSupabase, verifyFirebaseToken } from "./_auth.js";

export default async function handler(req, res) {
  let verified;
  try {
    verified = await verifyFirebaseToken(req);
  } catch (err) {
    return res.status(401).json({ error: err.message || "Unauthorized" });
  }

  const supabase = getServiceSupabase();

  // Create Ticket (student_uid is enforced from verified Firebase token)
  if (req.method === "POST") {
    const t = req.body || {};
    if (!t.id || !t.queryText || !t.category || !t.severity) {
      return res.status(400).json({ error: "Missing required ticket fields" });
    }

    const { data: prof } = await supabase
      .from("profiles")
      .select("*")
      .eq("uid", verified.uid)
      .maybeSingle();

    const row = {
      id: String(t.id),
      student_uid: verified.uid,
      student_name: prof
        ? `${prof.name} (${prof.year} ${prof.branch} · ${prof.section}, Roll: ${prof.roll_number})`
        : String(t.studentName || verified.email || "Student"),
      student_email: prof?.college_email || verified.email || "",
      student_phone: "",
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
      query_text: String(t.queryText).slice(0, 2000),
      summary: String(t.summary || t.queryText).slice(0, 120),
      category: String(t.category),
      severity: String(t.severity),
      status: "Open",
      upvotes: 0,
      voted_by: [],
      remark: "",
      attachment: t.attachment || null,
      rating: null,
      source: String(t.source || "Classifier"),
      timeline: Array.isArray(t.timeline) ? t.timeline : [],
      created_at: t.createdAt || new Date().toISOString(),
    };

    const { error } = await supabase
      .from("tickets")
      .upsert(row, { onConflict: "id" });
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

    return res.status(200).json({ ok: true, id: row.id });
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

  return res.status(405).json({ error: "Method not allowed" });
}