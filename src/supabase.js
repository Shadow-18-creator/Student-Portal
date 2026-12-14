import { createClient } from "@supabase/supabase-js";
import { INITIAL_TICKETS } from "../department.js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey)
  : null;

function mapRowToTicket(row) {
  return {
    id: row.id,
    studentUid: row.student_uid || "",
    studentName: row.student_name,
    studentEmail: row.student_email || "",
    studentPhone: row.student_phone || "",
    studentProfile: row.student_profile || null,
    queryText: row.query_text,
    summary: row.summary,
    category: row.category,
    severity: row.severity,
    status: row.status,
    upvotes: row.upvotes ?? 0,
    votedBy: Array.isArray(row.voted_by) ? row.voted_by : [],
    remark: row.remark || "",
    attachment: row.attachment || null,
    rating: row.rating ?? undefined,
    source: row.source || "Classifier",
    timeline: Array.isArray(row.timeline) ? row.timeline : [],
    escalatedAt: row.escalated_at || null,
    createdAt: row.created_at,
  };
}

function mapTicketToRow(ticket) {
  return {
    id: ticket.id,
    student_uid: ticket.studentUid || null,
    student_name: ticket.studentName,
    student_email: ticket.studentEmail || "",
    student_phone: "",
    student_profile: ticket.studentProfile ? { ...ticket.studentProfile, phoneNumber: "" } : null,
    query_text: ticket.queryText,
    summary: ticket.summary,
    category: ticket.category,
    severity: ticket.severity,
    status: ticket.status,
    upvotes: ticket.upvotes ?? 0,
    voted_by: Array.isArray(ticket.votedBy) ? ticket.votedBy : [],
    remark: ticket.remark || "",
    attachment: ticket.attachment || null,
    rating: typeof ticket.rating === "number" ? ticket.rating : null,
    source: ticket.source || "Classifier",
    timeline: Array.isArray(ticket.timeline) ? ticket.timeline : [],
    created_at: ticket.createdAt || new Date().toISOString(),
  };
}

export async function getSupabaseProfile(uid) {
  if (!supabase || !uid) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("uid", uid)
    .maybeSingle();
  if (error || !data) return null;
  return {
    uid: data.uid,
    collegeEmail: data.college_email,
    name: data.name,
    branch: data.branch,
    year: data.year,
    section: data.section,
    rollNumber: data.roll_number,
    phoneNumber: data.phone_number || "",
    googleEmail: data.google_email || "",
    updatedAt: data.updated_at,
  };
}

export async function saveSupabaseProfile(uid, profile) {
  if (!supabase) return null;
  const row = {
    uid,
    college_email: profile.collegeEmail,
    name: profile.name,
    branch: profile.branch,
    year: profile.year,
    section: profile.section,
    roll_number: profile.rollNumber,
    phone_number: profile.phoneNumber || "",
    google_email: profile.googleEmail || "",
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("profiles").upsert(row, { onConflict: "uid" });
  if (error) throw error;
  return { ...profile, uid, updatedAt: row.updated_at };
}

export function subscribeSupabaseTickets(callback) {
  if (!supabase) return () => {};

  async function fetchAndEmit() {
    const { data, error } = await supabase
      .from("tickets")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Supabase tickets fetch error:", error);
      return;
    }
    if (!data || data.length === 0) {
      const seedRows = INITIAL_TICKETS.map((t) => mapTicketToRow({ ...t, votedBy: [] }));
      const { error: seedErr } = await supabase.from("tickets").upsert(seedRows);
      if (!seedErr) {
        callback(INITIAL_TICKETS.map((t) => ({ ...t, votedBy: [] })));
      }
      return;
    }
    callback(data.map(mapRowToTicket));
  }

  fetchAndEmit();
  const onRefresh = () => fetchAndEmit();
  if (typeof window !== "undefined") {
    window.addEventListener("supabase-refresh-tickets", onRefresh);
  }

  const channel = supabase
    .channel("public:tickets")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "tickets" },
      () => {
        fetchAndEmit();
  const onRefresh = () => fetchAndEmit();
  if (typeof window !== "undefined") {
    window.addEventListener("supabase-refresh-tickets", onRefresh);
  }
      }
    )
    .subscribe();

  return () => {
    if (typeof window !== "undefined") {
      window.removeEventListener("supabase-refresh-tickets", onRefresh);
    }
    supabase.removeChannel(channel);
  };
}

export async function createSupabaseTicket(ticket) {
  if (!supabase) return;
  const { error } = await supabase
    .from("tickets")
    .upsert(mapTicketToRow(ticket), { onConflict: "id" });
  if (error) throw error;
  if (ticket.studentPhone) {
    await supabase.from("ticket_private_contacts").insert({
      ticket_id: ticket.id,
      student_phone: ticket.studentPhone,
    });
  }
}

export async function fetchDepartmentPhones(deptKey, passcode) {
  if (!supabase || !deptKey || !passcode) return {};
  const { data, error } = await supabase.rpc("get_department_ticket_phones", {
    p_dept: deptKey,
    p_passcode: passcode,
  });
  if (error || !Array.isArray(data)) return {};
  const map = {};
  for (const row of data) {
    if (row.ticket_id && row.student_phone) {
      map[row.ticket_id] = row.student_phone;
    }
  }
  return map;
}

export async function updateSupabaseTicket(ticketId, updates) {
  if (!supabase) return;
  const patch = {};
  if ("status" in updates) patch.status = updates.status;
  if ("severity" in updates) patch.severity = updates.severity;
  if ("category" in updates) patch.category = updates.category;
  if ("remark" in updates) patch.remark = updates.remark;
  if ("rating" in updates) patch.rating = updates.rating;
  if ("timeline" in updates) patch.timeline = updates.timeline;

  const { error } = await supabase.from("tickets").update(patch).eq("id", ticketId);
  if (error) throw error;
}

export async function toggleSupabaseVote(ticketId, uid, alreadyVoted) {
  if (!supabase) return;
  const { data, error } = await supabase
    .from("tickets")
    .select("upvotes, voted_by")
    .eq("id", ticketId)
    .single();
  if (error || !data) throw error;

  const currentVotes = data.upvotes ?? 0;
  const votedBy = Array.isArray(data.voted_by) ? data.voted_by : [];
  const nextVotedBy = alreadyVoted
    ? votedBy.filter((id) => id !== uid)
    : votedBy.includes(uid)
    ? votedBy
    : [...votedBy, uid];

  const { error: updErr } = await supabase
    .from("tickets")
    .update({
      upvotes: alreadyVoted ? Math.max(0, currentVotes - 1) : currentVotes + 1,
      voted_by: nextVotedBy,
    })
    .eq("id", ticketId);
  if (updErr) throw updErr;
}
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export async function uploadTicketAttachment(file, ticketId) {
  if (!supabase || !file) return null;
  if (!ALLOWED_ATTACHMENT_TYPES.has((file.type || "").toLowerCase())) {
    throw new Error("Only JPEG, PNG, WEBP, or GIF images are allowed.");
  }
  if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("Attachment must be between 1 byte and 5 MB.");
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${ticketId}/${Date.now()}-${safeName}`;
  const { error } = await supabase.storage
    .from("ticket-attachments")
    .upload(path, file, { contentType: file.type, upsert: true });
  if (error) throw error;
  return {
    name: file.name,
    dataUrl: "",
    storagePath: path,
  };
}

export async function runSlaEscalation() {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("escalate_overdue_tickets");
  if (error) return [];
  return Array.isArray(data) ? data : [];
}