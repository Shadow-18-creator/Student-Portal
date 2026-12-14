import crypto from "node:crypto";
import { DEPARTMENTS } from "../department.js";
import { classifyQuery, keywordClassify } from "../classifier.js";
import { getServiceSupabase, verifyFirebaseToken } from "./_auth.js";
import {
  normalizePhoneDigits,
  parseOfflineSms,
} from "../src/utils/smsOffline.js";

const VALID_CATEGORIES = new Set(Object.keys(DEPARTMENTS));
const VALID_SEVERITIES = new Set(["Low", "Medium", "High", "Critical"]);

function secretsMatch(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isValidDeptAuth(deptKey, passcode) {
  if (!deptKey || !passcode) return false;
  if (deptKey === "DEAN" && passcode === DEPARTMENTS.DEAN?.passcode) {
    return true;
  }
  return Boolean(
    DEPARTMENTS[deptKey]?.passcode && passcode === DEPARTMENTS[deptKey].passcode
  );
}

function resolveDeptByPhone(recipientPhone) {
  const target = normalizePhoneDigits(recipientPhone);
  if (!target) return "";
  const matches = Object.values(DEPARTMENTS)
    .filter((dept) => normalizePhoneDigits(dept.pocPhone) === target)
    .map((dept) => dept.key);
  // Only route by recipient phone if it uniquely belongs to one department
  return matches.length === 1 ? matches[0] : "";
}

async function findStudentByPhone(supabase, senderPhone) {
  const target = normalizePhoneDigits(senderPhone);
  if (!target || target.length < 7) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "uid, college_email, name, branch, year, section, roll_number, phone_number"
    )
    .neq("phone_number", "");
  if (error) {
    throw new Error(`Profile lookup failed: ${error.message}`);
  }
  if (!Array.isArray(data)) return null;

  return (
    data.find((p) => normalizePhoneDigits(p.phone_number) === target) || null
  );
}

export default async function handler(req, res) {
  const supabase = getServiceSupabase();

  // Parse URL-encoded Twilio webhook body if delivered as raw string
  let parsedBody = req.body;
  if (typeof parsedBody === "string") {
    parsedBody = Object.fromEntries(new URLSearchParams(parsedBody));
  }
  parsedBody = parsedBody || {};

  // Automated SMS Gateway Webhook (Twilio / MSG91 / Android SMS Forwarder)
  if (
    req.method === "POST" &&
    !["log_manual", "promote", "raise_from_phone", "dismiss"].includes(
      parsedBody?.action
    )
  ) {
    const webhookSecret = process.env.SMS_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res
        .status(500)
        .json({ ok: false, error: "SMS_WEBHOOK_SECRET is not configured" });
    }
    const authHeader = req.headers?.authorization || "";
    const bearer = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const querySecret = String(req.query?.secret || "").trim();
    const provided =
      bearer ||
      String(req.headers?.["x-sms-webhook-secret"] || "").trim() ||
      querySecret;
    if (!provided || !secretsMatch(provided, webhookSecret)) {
      return res.status(401).json({ ok: false, error: "Unauthorized webhook" });
    }

    const body = parsedBody;
    const senderPhone = String(body.From || body.senderPhone || "").trim();
    const recipientPhone = String(body.To || body.recipientPhone || "").trim();
    const rawSms = String(body.Body || body.message || body.rawSms || "").trim();

    if (!senderPhone || !rawSms) {
      return res
        .status(400)
        .json({ ok: false, error: "Missing senderPhone or message body" });
    }

    const parsed = parseOfflineSms(rawSms);
    const deptFromBody = VALID_CATEGORIES.has(body.department)
      ? body.department
      : "";
    const deptFromTag = VALID_CATEGORIES.has(parsed.offlineCategory)
      ? parsed.offlineCategory
      : "";
    const deptFromPhone = resolveDeptByPhone(recipientPhone);
    const deptFromKeywords = keywordClassify(parsed.queryText)?.category;
    const department =
      deptFromBody || deptFromTag || deptFromPhone || deptFromKeywords || "DEAN";

    const matchedProfile = await findStudentByPhone(supabase, senderPhone);
    const id = `SMS-${crypto.randomUUID()}`;

    const row = {
      id,
      department,
      recipient_phone: recipientPhone || DEPARTMENTS[department]?.pocPhone || "",
      sender_phone: senderPhone.slice(0, 30),
      raw_sms: rawSms.slice(0, 2000),
      query_text: parsed.queryText.slice(0, 2000),
      offline_category: parsed.offlineCategory || department,
      offline_severity: parsed.offlineSeverity || "Medium",
      matched_uid: matchedProfile?.uid || null,
      matched_student_name: matchedProfile?.name || "",
      matched_student_email: matchedProfile?.college_email || "",
      status: "Pending",
      promoted_ticket_id: null,
      received_at: new Date().toISOString(),
    };

    const { error } = await supabase.from("sms_offline_inbox").insert(row);
    if (error) return res.status(500).json({ ok: false, error: error.message });

    return res.status(200).json({ ok: true, id: row.id, item: row });
  }

  // Admin endpoints below require Firebase JWT + Department Passcode
  let verified;
  try {
    verified = await verifyFirebaseToken(req);
  } catch (err) {
    return res.status(401).json({ error: err.message || "Unauthorized" });
  }

  if (req.method === "GET") {
    const deptKey = String(
      req.headers?.["x-dept-key"] || req.query?.deptKey || ""
    ).toUpperCase();
    const passcode = String(
      req.headers?.["x-dept-passcode"] || req.query?.passcode || ""
    );

    if (!isValidDeptAuth(deptKey, passcode)) {
      return res
        .status(403)
        .json({ error: "Invalid department passcode authorization" });
    }

    let query = supabase
      .from("sms_offline_inbox")
      .select("*")
      .order("received_at", { ascending: false })
      .limit(100);

    if (deptKey !== "DEAN") {
      query = query.eq("department", deptKey);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, items: data || [] });
  }

  if (req.method === "POST") {
    const { action, adminAuth } = req.body || {};
    const deptKey = String(adminAuth?.deptKey || "").toUpperCase();
    const passcode = String(adminAuth?.passcode || "");

    if (!isValidDeptAuth(deptKey, passcode)) {
      return res
        .status(403)
        .json({ error: "Invalid department passcode authorization" });
    }

    if (action === "log_manual") {
      const senderPhone = String(req.body?.senderPhone || "").trim();
      const rawSms = String(req.body?.rawSms || "").trim();
      if (!senderPhone || !rawSms) {
        return res
          .status(400)
          .json({ error: "Sender phone number and SMS text are required" });
      }

      const parsed = parseOfflineSms(rawSms);
      const targetDept =
        deptKey === "DEAN" && VALID_CATEGORIES.has(parsed.offlineCategory)
          ? parsed.offlineCategory
          : deptKey;

      const matchedProfile = await findStudentByPhone(supabase, senderPhone);
      const row = {
        id: `SMS-${crypto.randomUUID()}`,
        department: targetDept,
        recipient_phone: DEPARTMENTS[targetDept]?.pocPhone || "",
        sender_phone: senderPhone.slice(0, 30),
        raw_sms: rawSms.slice(0, 2000),
        query_text: parsed.queryText.slice(0, 2000),
        offline_category: parsed.offlineCategory || targetDept,
        offline_severity: parsed.offlineSeverity || "Medium",
        matched_uid: matchedProfile?.uid || null,
        matched_student_name: matchedProfile?.name || "",
        matched_student_email: matchedProfile?.college_email || "",
        status: "Pending",
        promoted_ticket_id: null,
        received_at: new Date().toISOString(),
      };

      const { error } = await supabase.from("sms_offline_inbox").insert(row);
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ ok: true, item: row, matchedProfile });
    }

    if (action === "promote") {
      const smsId = String(req.body?.smsId || "").trim();
      const allowUnverified = Boolean(req.body?.allowUnverified);
      if (!smsId) {
        return res.status(400).json({ error: "Missing smsId" });
      }

      const { data: smsItem, error: fetchErr } = await supabase
        .from("sms_offline_inbox")
        .select("*")
        .eq("id", smsId)
        .single();
      if (fetchErr || !smsItem) {
        return res.status(404).json({ error: "SMS intake record not found" });
      }
      if (deptKey !== "DEAN" && smsItem.department !== deptKey) {
        return res
          .status(403)
          .json({ error: "Not authorized for this department's SMS inbox" });
      }
      if (smsItem.status === "Promoted" && smsItem.promoted_ticket_id) {
        return res.status(409).json({
          error: `Already promoted to ${smsItem.promoted_ticket_id}`,
        });
      }

      // Verify sender phone against registered student profiles
      const prof = await findStudentByPhone(supabase, smsItem.sender_phone);
      if (!prof && !allowUnverified) {
        return res.status(404).json({
          error:
            "No registered student profile matches this sender phone number.",
          code: "UNVERIFIED_PHONE",
        });
      }

      // Re-evaluate online with AI classifier
      const aiResult = await classifyQuery(smsItem.query_text);
      const category = VALID_CATEGORIES.has(aiResult?.category)
        ? aiResult.category
        : VALID_CATEGORIES.has(smsItem.department)
        ? smsItem.department
        : "MAINTENANCE";
      const severity = VALID_SEVERITIES.has(aiResult?.severity)
        ? aiResult.severity
        : "Medium";
      const slaHours = DEPARTMENTS[category]?.slaHours ?? 24;
      const summary = String(aiResult?.summary || smsItem.query_text).slice(
        0,
        120
      );
      const source = `${aiResult?.source || "Smart Rule Engine"} (SMS Intake)`;
      const createdAt = new Date().toISOString();
      const ticketId = `TKT-${crypto.randomUUID()}`;

      const ticketRow = {
        id: ticketId,
        student_uid: prof?.uid || null,
        student_name: prof
          ? `${prof.name} (${prof.year} ${prof.branch} · ${prof.section}, Roll: ${prof.roll_number})`
          : `Unverified SMS (${smsItem.sender_phone})`,
        student_email: prof?.college_email || "",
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
        query_text: smsItem.query_text,
        summary,
        category,
        severity,
        status: "Open",
        upvotes: 0,
        voted_by: [],
        remark: `[SMS INTAKE] Received from ${smsItem.sender_phone} & verified by ${verified.email || "Admin"}`,
        attachment: null,
        rating: null,
        source,
        timeline: [
          {
            action: `Offline SMS received on ${smsItem.department} & re-evaluated online -> ${category} (${severity}, SLA: ${slaHours}h)`,
            at: createdAt,
          },
        ],
        created_at: createdAt,
      };

      const { error: insErr } = await supabase.from("tickets").insert(ticketRow);
      if (insErr) return res.status(500).json({ error: insErr.message });

      const phoneToStore = prof?.phone_number || smsItem.sender_phone;
      if (phoneToStore) {
        await supabase.from("ticket_private_contacts").upsert(
          {
            ticket_id: ticketId,
            student_phone: String(phoneToStore).slice(0, 30),
          },
          { onConflict: "ticket_id" }
        );
      }

      await supabase
        .from("sms_offline_inbox")
        .update({
          status: "Promoted",
          promoted_ticket_id: ticketId,
          matched_uid: prof?.uid || null,
          matched_student_name: prof?.name || "",
          matched_student_email: prof?.college_email || "",
        })
        .eq("id", smsId);

      return res.status(200).json({
        ok: true,
        ticketId,
        category,
        severity,
        slaHours,
        source,
        matchedProfile: prof
          ? {
              uid: prof.uid,
              name: prof.name,
              collegeEmail: prof.college_email,
              branch: prof.branch,
              year: prof.year,
              section: prof.section,
              rollNumber: prof.roll_number,
            }
          : null,
      });
    }

    if (action === "raise_from_phone") {
      const senderPhone = String(parsedBody?.senderPhone || "").trim();
      const queryText = String(parsedBody?.queryText || "")
        .trim()
        .slice(0, 2000);
      const smsId = String(parsedBody?.smsId || "").trim();
      const allowUnverified = Boolean(parsedBody?.allowUnverified);

      if (!senderPhone || !queryText) {
        return res.status(400).json({
          error: "Student phone number and query text are required",
        });
      }

      const prof = await findStudentByPhone(supabase, senderPhone);
      if (!prof && !allowUnverified) {
        return res.status(404).json({
          error:
            "No registered student profile matches this phone number in the database.",
          code: "UNVERIFIED_PHONE",
        });
      }

      const aiResult = await classifyQuery(queryText);
      const category = VALID_CATEGORIES.has(aiResult?.category)
        ? aiResult.category
        : deptKey === "DEAN"
        ? "MAINTENANCE"
        : deptKey;
      const severity = VALID_SEVERITIES.has(aiResult?.severity)
        ? aiResult.severity
        : "Medium";
      const slaHours = DEPARTMENTS[category]?.slaHours ?? 24;
      const summary = String(aiResult?.summary || queryText).slice(0, 120);
      const source = `${aiResult?.source || "Smart Rule Engine"} (Admin SMS Raiser)`;
      const createdAt = new Date().toISOString();
      const ticketId = `TKT-${crypto.randomUUID()}`;

      const ticketRow = {
        id: ticketId,
        student_uid: prof?.uid || null,
        student_name: prof
          ? `${prof.name} (${prof.year} ${prof.branch} · ${prof.section}, Roll: ${prof.roll_number})`
          : `Unverified SMS (${senderPhone})`,
        student_email: prof?.college_email || "",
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
        remark: `[ADMIN SMS RAISER] Raised from ${senderPhone} by ${verified.email || "Admin"}`,
        attachment: null,
        rating: null,
        source,
        timeline: [
          {
            action: `Admin raised from SMS (${senderPhone}) & AI classified -> ${category} (${severity}, SLA: ${slaHours}h)`,
            at: createdAt,
          },
        ],
        created_at: createdAt,
      };

      const { error: insErr } = await supabase.from("tickets").insert(ticketRow);
      if (insErr) return res.status(500).json({ error: insErr.message });

      const phoneToStore = prof?.phone_number || senderPhone;
      if (phoneToStore) {
        await supabase.from("ticket_private_contacts").upsert(
          {
            ticket_id: ticketId,
            student_phone: String(phoneToStore).slice(0, 30),
          },
          { onConflict: "ticket_id" }
        );
      }

      if (smsId) {
        await supabase
          .from("sms_offline_inbox")
          .update({
            status: "Promoted",
            promoted_ticket_id: ticketId,
            matched_uid: prof?.uid || null,
            matched_student_name: prof?.name || "",
            matched_student_email: prof?.college_email || "",
          })
          .eq("id", smsId);
      }

      return res.status(200).json({
        ok: true,
        ticketId,
        category,
        severity,
        slaHours,
        summary,
        source,
        matchedProfile: prof
          ? {
              uid: prof.uid,
              name: prof.name,
              collegeEmail: prof.college_email,
              branch: prof.branch,
              year: prof.year,
              section: prof.section,
              rollNumber: prof.roll_number,
            }
          : null,
      });
    }

    if (action === "dismiss") {
      const smsId = String(req.body?.smsId || "").trim();
      if (!smsId) return res.status(400).json({ error: "Missing smsId" });
      const { error } = await supabase
        .from("sms_offline_inbox")
        .update({ status: "Dismissed" })
        .eq("id", smsId);
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "Unsupported action" });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
