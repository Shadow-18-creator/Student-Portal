import { useEffect, useState } from "react";
import { getFirebaseAuthHeaders } from "../firebase.js";
import { apiUrl } from "../utils/apiBase.js";

// In-memory cache of short-lived signed URLs keyed by storagePath
const signedUrlCache = new Map();

export default function TicketAttachmentImage({
  attachment,
  className = "max-h-36 rounded-lg border border-slate-200 object-cover",
}) {
  const storagePath = attachment?.storagePath || "";
  const inlineDataUrl =
    typeof attachment?.dataUrl === "string" &&
    attachment.dataUrl.startsWith("data:image/")
      ? attachment.dataUrl
      : "";

  const [src, setSrc] = useState(() => {
    if (inlineDataUrl) return inlineDataUrl;
    if (storagePath) {
      const cached = signedUrlCache.get(storagePath);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.url;
      }
    }
    return "";
  });

  useEffect(() => {
    if (inlineDataUrl) {
      setSrc(inlineDataUrl);
      return;
    }
    if (!storagePath) {
      setSrc("");
      return;
    }

    const cached = signedUrlCache.get(storagePath);
    if (cached && cached.expiresAt > Date.now()) {
      setSrc(cached.url);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const headers = await getFirebaseAuthHeaders();
        const res = await fetch(apiUrl("/api/attachments"), {
          method: "POST",
          headers,
          body: JSON.stringify({ path: storagePath }),
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json?.signedUrl) {
          const ttlMs = Math.max(30, (json.expiresIn || 300) - 30) * 1000;
          signedUrlCache.set(storagePath, {
            url: json.signedUrl,
            expiresAt: Date.now() + ttlMs,
          });
          setSrc(json.signedUrl);
        }
      } catch {
        // Ignore transient offline/auth errors when resolving signed URL
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [inlineDataUrl, storagePath]);

  if (!src) return null;

  return (
    <div className="mt-2.5">
      <img
        src={src}
        alt={attachment?.name || "Ticket attachment"}
        className={className}
      />
    </div>
  );
}
