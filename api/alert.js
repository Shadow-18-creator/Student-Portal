export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { ticketId, category, severity, summary, pocEmail, emergencyType } =
    req.body || {};

  if (!ticketId || !summary) {
    return res.status(400).json({ error: "Missing ticketId or summary" });
  }

  const resendKey = process.env.RESEND_API_KEY;
  const targetEmail = pocEmail || "dean.students@college.edu";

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