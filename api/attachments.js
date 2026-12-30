import { getServiceSupabase, verifyFirebaseToken } from "./_auth.js";

const TICKET_STORAGE_PATH_RE = /^TKT-[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/;
const SIGNED_URL_TTL_SECONDS = 300; // 5 minutes

export function isValidAttachmentPath(path) {
  return (
    typeof path === "string" &&
    !path.includes("..") &&
    TICKET_STORAGE_PATH_RE.test(path)
  );
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return res.status(200).end();
  try {
    await verifyFirebaseToken(req);
  } catch (err) {
    return res.status(401).json({ error: err.message || "Unauthorized" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { path, paths } = req.body || {};
  const supabase = getServiceSupabase();

  if (Array.isArray(paths)) {
    if (paths.length === 0 || paths.length > 50) {
      return res
        .status(400)
        .json({ error: "paths must contain between 1 and 50 entries" });
    }
    if (!paths.every(isValidAttachmentPath)) {
      return res.status(400).json({ error: "Invalid attachment storagePath" });
    }

    const { data, error } = await supabase.storage
      .from("ticket-attachments")
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const signedUrls = {};
    for (const item of data || []) {
      if (item?.path && item?.signedUrl) {
        signedUrls[item.path] = item.signedUrl;
      }
    }
    return res.status(200).json({
      ok: true,
      signedUrls,
      expiresIn: SIGNED_URL_TTL_SECONDS,
    });
  }

  if (!isValidAttachmentPath(path)) {
    return res.status(400).json({ error: "Invalid attachment storagePath" });
  }

  const { data, error } = await supabase.storage
    .from("ticket-attachments")
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error) {
    return res.status(500).json({ error: error.message });
  }

  return res.status(200).json({
    ok: true,
    signedUrl: data?.signedUrl || "",
    expiresIn: SIGNED_URL_TTL_SECONDS,
  });
}
