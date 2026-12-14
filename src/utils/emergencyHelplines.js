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
        number: "+91-9259053184",
        note: "Health Room, Ground Floor (Dr. M. Kapoor)",
      },
      {
        label: "Nearest Hospital Emergency",
        number: "+91-9259053184",
        note: "24x7 Casualty & Trauma Desk",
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
        number: "+91-9259053184",
        note: "Maintenance Yard, Gate 2 (Mr. K. Das)",
      },
      {
        label: "Campus Main Gate Security",
        number: "+91-9259053184",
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
        number: "+91-9259053184",
        note: "Main Gate Security Desk",
      },
      {
        label: "Chief Warden / Dean Emergency",
        number: "+91-9259053184",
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
    /(medical|ambulance|bleeding|blood|khoon|unconscious|behosh|faint|fainted|dizzy|chakkar|seizure|fits|mirgi|injury|injured|fracture|fractured|broken\s*(bone|arm|leg|hand|foot|wrist|ankle|rib|nose|jaw|collarbone|finger|toe|neck|back|spine)|bone\s*(got\s*)?(broken|broke|fractured|cracked)|haddi\s*(toot|tuti|broken)|broke\s*(my|his|her|a)?\s*(bone|arm|leg|hand|foot|wrist|ankle)|dislocat|moch|concussion|head\s*injury|sar\s*pe\s*chot|chest\s*pain|seene\s*me\s*dard|heart\s*attack|cardiac|breathing|breathless|suffocat|asthma|saans|choking|overdose|poison|zeher|food\s*poisoning|vomit|ulti|diarrhea|dast|dehydrat|high\s*fever|tabiyat\s*kharab|hospital|doctor|first\s*aid|burn\s*injury|jal\s*gaya|electrocut|snake\s*bite|saamp|dog\s*bite|suicide|self\s*harm|khudkushi)/.test(
      clean
    )
  ) {
    return "MEDICAL";
  }

  if (
    /(fire|aag|flame|flames|smoke|dhua|short\s*circuit|spark|sparking|gas\s*leak|lpg|cylinder\s*leak|explosion|blast|burning|transformer\s*blast|blaze)/.test(
      clean
    )
  ) {
    return "FIRE";
  }

  if (
    /(police|ragging|harass|assault|attack|hamla|marpeet|maara|peeta|beating|jhagda|ladai|threat|dhamki|stalk|peecha|abuse|molest|eve\s*teasing|chedkhani|chhedkhani|intruder|trespass|weapon|knife|chaku|gun|bandook|fight|violence|theft|stole|stolen|chor|chori|robbery|loot|snatch|kidnap|blackmail)/.test(
      clean
    )
  ) {
    return "POLICE";
  }

  return null;
}