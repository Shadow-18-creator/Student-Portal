export function normalizePhoneDigits(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function formatOfflineSmsBody({
  category = "MAINTENANCE",
  severity = "Medium",
  studentName = "",
  rollNumber = "",
  phoneNumber = "",
  queryText = "",
}) {
  const cat = String(category || "MAINTENANCE").toUpperCase();
  const sev = String(severity || "Medium");
  const meta = [
    studentName ? `Name:${studentName}` : "",
    rollNumber ? `Roll:${rollNumber}` : "",
    phoneNumber ? `Ph:${phoneNumber}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const cleanQuery = String(queryText || "").trim().slice(0, 320);
  return meta
    ? `[SP-SMS|${cat}|${sev}] ${meta} | ${cleanQuery}`
    : `[SP-SMS|${cat}|${sev}] ${cleanQuery}`;
}

export function buildSmsHref(pocPhone, body) {
  const cleanPhone = String(pocPhone || "").replace(/[^\d+]/g, "");
  if (!cleanPhone) return "";
  return `sms:${cleanPhone}?body=${encodeURIComponent(String(body || ""))}`;
}

export function parseOfflineSms(rawText) {
  const raw = String(rawText || "").trim();
  const headerMatch = raw.match(
    /^\[SP-SMS\|([A-Z_]+)\|(Low|Medium|High|Critical)\]\s*(.*)$/is
  );
  if (!headerMatch) {
    return {
      offlineCategory: "",
      offlineSeverity: "Medium",
      queryText: raw,
    };
  }

  const offlineCategory = headerMatch[1].toUpperCase();
  const offlineSeverity =
    headerMatch[2].charAt(0).toUpperCase() +
    headerMatch[2].slice(1).toLowerCase();
  let remainder = (headerMatch[3] || "").trim();
  const pipeIdx = remainder.indexOf("|");
  if (pipeIdx !== -1) {
    remainder = remainder.slice(pipeIdx + 1).trim();
  }

  return {
    offlineCategory,
    offlineSeverity,
    queryText: remainder || raw,
  };
}
