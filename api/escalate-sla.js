export default async function handler(req, res) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return res.status(200).json({ ok: false, reason: "Supabase env missing" });
  }

  try {
    const resp = await fetch(`${url}/rest/v1/rpc/escalate_overdue_tickets`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: "{}",
    });
    const escalated = await resp.json();
    return res.status(200).json({ ok: true, escalated });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}