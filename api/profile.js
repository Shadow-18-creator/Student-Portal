import { getServiceSupabase, verifyFirebaseToken } from "./_auth.js";

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return res.status(200).end();
  let verified;
  try {
    verified = await verifyFirebaseToken(req);
  } catch (err) {
    return res.status(401).json({ error: err.message || "Unauthorized" });
  }

  const supabase = getServiceSupabase();

  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("uid", verified.uid)
      .maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(200).json({ profile: null });
    return res.status(200).json({
      profile: {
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
      },
    });
  }

  if (req.method === "POST") {
    const p = req.body || {};
    const row = {
      uid: verified.uid,
      college_email: String(p.collegeEmail || verified.email || "").trim(),
      name: String(p.name || "").trim(),
      branch: String(p.branch || "").trim(),
      year: String(p.year || "").trim(),
      section: String(p.section || "").trim(),
      roll_number: String(p.rollNumber || "").trim(),
      phone_number: String(p.phoneNumber || "").trim(),
      google_email: String(p.googleEmail || verified.email || "").trim(),
      updated_at: new Date().toISOString(),
    };

    if (!row.name || !row.college_email || !row.roll_number) {
      return res.status(400).json({ error: "Missing required profile fields" });
    }

    const { error } = await supabase
      .from("profiles")
      .upsert(row, { onConflict: "uid" });
    if (error) return res.status(500).json({ error: error.message });

    return res.status(200).json({
      profile: {
        uid: row.uid,
        collegeEmail: row.college_email,
        name: row.name,
        branch: row.branch,
        year: row.year,
        section: row.section,
        rollNumber: row.roll_number,
        phoneNumber: row.phone_number,
        googleEmail: row.google_email,
        updatedAt: row.updated_at,
      },
    });
  }

  return res.status(405).json({ error: "Method not allowed" });
}