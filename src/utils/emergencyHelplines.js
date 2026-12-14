export const EMERGENCY_GROUPS = {
  MEDICAL: {
    key: "MEDICAL",
    title: "Medical & Ambulance Emergency",
    subtitle: "Immediate medical help & nearest hospital dispatch",
    accent: "rose",
    tollFree: [
      { label: "National Emergency", number: "112", note: "24x7 Toll-Free" },
      { label: "Ambulance Service", number: "108", note: "24x7 Toll-Free" },
      { label: "Medical Helpline", number: "102", note: "24x7 Toll-Free" },
    ],
    local: [
      {
        label: "Campus Medical Center",
        number: "+91-0000-000108",
        note: "Health Room, Ground Floor (update with campus number)",
      },
      {
        label: "Nearest Hospital Emergency",
        number: "+91-0000-000102",
        note: "24x7 Casualty & Trauma Desk (update with local hospital)",
      },
    ],
  },
  FIRE: {
    key: "FIRE",
    title: "Fire Brigade & Electrical Hazard",
    subtitle: "Fire, smoke, gas leak, or short-circuit emergency",
    accent: "amber",
    tollFree: [
      { label: "Fire Brigade", number: "101", note: "24x7 Toll-Free" },
      { label: "National Emergency", number: "112", note: "24x7 Toll-Free" },
    ],
    local: [
      {
        label: "Campus Estate & Fire Safety",
        number: "+91-0000-000101",
        note: "Maintenance Yard, Gate 2 (Mr. K. Das)",
      },
      {
        label: "Campus Main Gate Security",
        number: "+91-0000-000100",
        note: "24x7 Security Control Room",
      },
    ],
  },
  POLICE: {
    key: "POLICE",
    title: "Police, Anti-Ragging & Security",
    subtitle: "Harassment, ragging, threat, theft, or campus intrusion",
    accent: "indigo",
    tollFree: [
      { label: "Police Emergency", number: "100", note: "24x7 Toll-Free" },
      { label: "National Emergency", number: "112", note: "24x7 Toll-Free" },
      { label: "Women Helpline", number: "1091", note: "24x7 Toll-Free" },
      {
        label: "UGC Anti-Ragging Helpline",
        number: "1800-180-5522",
        note: "24x7 Toll-Free",
      },
    ],
    local: [
      {
        label: "Campus Security Control",
        number: "+91-0000-000100",
        note: "Main Gate Security Desk",
      },
      {
        label: "Chief Warden / Dean Emergency",
        number: "+91-0000-000112",
        note: "Hostel Block 1 / Admin Building",
      },
    ],
  },
};

function stripNegations(lower) {
  return lower.replace(
    /\b(no|not|never|without|neither|nor)\s+(an?\s+|any\s+)?[a-z]+(\s+(?:or|nor|and)\s+(?:an?\s+)?[a-z]+)*/g,
    " "
  );
}

/**
 * Detects "MEDICAL", "FIRE", or "POLICE" offline in milliseconds.
 */
export function detectEmergencyType(text) {
  const clean = stripNegations(String(text || "").toLowerCase());
  if (!clean.trim()) return null;

  if (
    /(medical|ambulance|bleeding|blood|unconscious|faint|injury|injured|fracture|chest pain|breathing|poison|zeher|vomit|ulti|diarrhea|tabiyat kharab|hospital|heart attack|burn injury)/.test(
      clean
    )
  ) {
    return "MEDICAL";
  }

  if (
    /(fire|aag|smoke|short circuit|spark|gas leak|explosion|burning)/.test(
      clean
    )
  ) {
    return "FIRE";
  }

  if (
    /(police|ragging|harass|assault|marpeet|threat|stalk|abuse|intruder|weapon|fight|violence|theft|robbery)/.test(
      clean
    )
  ) {
    return "POLICE";
  }

  return null;
}