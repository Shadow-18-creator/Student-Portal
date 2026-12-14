import { detectEmergencyType } from "./src/utils/emergencyHelplines.js";

// Weighted Multi-Signal Rule Engine (Offline Fail-Safe Classifier)
const CATEGORY_RULES = {
  IT: [
    // Network & Connectivity
    {
      pattern: /(wifi|wi-fi|internet|\blan\b|network|router|modem|hotspot|bandwidth|ethernet|\bnet\b|disconnected|dns|vpn|proxy|firewall)/g,
      weight: 3,
    },
    // Portals, Websites, Accounts & Documentation/Records
    {
      pattern: /(portal|erp|lms|moodle|website|webpage|app|server|database|login|password|account|otp|outlook|email|2fa|mfa|roll number|roll no|id card|document|documentation|documents|submit document|registration|profile update|record|software|license|500 error|404)/g,
      weight: 3,
    },
    // Classroom & Lab Hardware
    {
      pattern: /(projector|smartboard|computer|desktop|laptop|lab pc|monitor|keyboard|mouse|printer|scanner|hdmi|vga|speaker|mic|cctv|biometric)/g,
      weight: 2,
    },
  ],
  EXAM: [
    // Official Exam Documents & Assessments
    {
      pattern: /(hall ticket|admit card|exam|pariksha|revaluation|rechecking|marksheet|transcript|degree|provisional|bonafide|migration|midsem|endsem|quiz|practical|viva)/g,
      weight: 3,
    },
    // Academic, Marks, Teachers & Class Issues
    {
      pattern: /(marks|grade|cgpa|sgpa|result|attendance|detained|debarred|syllabus|backlog|arrear|supplementary|reappear|scholarship|teacher|professor|faculty|lecturer|lecture|class|assignment|internal marks|academic)/g,
      weight: 3,
    },
    // Scheduling & Subjects
    {
      pattern: /(subject code|course code|elective|invigilator|seating|timetable|date sheet|exam center)/g,
      weight: 2,
    },
  ],
  HOSTEL: [
    // Mess, Kitchen & Food Quality
    {
      pattern: /(mess|food|khana|dinner|lunch|breakfast|nashta|snacks|meal|canteen|roti|chappati|chapati|sabzi|dal|chawal|rice|thali|kitchen|cook|catering|utensil)/g,
      weight: 3,
    },
    // Hostel Rooms, Warden & Hygiene
    {
      pattern: /(hostel|warden|caretaker|roommate|curfew|outpass|gate pass|dorm|kamra|allotment|laundry|washing machine|bed|mattress|almirah|cupboard|mosquito|bedbug|khatmal|pest)/g,
      weight: 2,
    },
  ],
  MAINTENANCE: [
    // Water, Plumbing & Cleaning / Housekeeping
    {
      pattern: /(water cooler|water purifier|\bro\b|paani|pani|plumber|plumbing|pipe|tap|nal|leak|leaking|seepage|washroom|toilet|bathroom|urinal|flush|drain|sewage|gutter|motor|pump|clean|cleaning|sweeper|housekeeping|garbage|dustbin|repair)/g,
      weight: 3,
    },
    // Electrical, Fans, AC & Lighting
    {
      pattern: /(fan|pankha|\bac\b|air conditioner|geyser|heater|light|bulb|tube|tubelight|switch|socket|plug|mcb|fuse|generator|ups|inverter|voltage)/g,
      weight: 2,
    },
    // Civil, Carpentry, Lifts & Electrical Hazards
    {
      pattern: /(spark|sparking|electric|bijli|karant|short circuit|wiring|door|darwaza|window|khidki|glass|lock|latch|lift|elevator|ceiling|chhat|wall|floor|tile|stair|railing|bench|desk|chair|roof|streetlight)/g,
      weight: 2,
    },
  ],
  MEDICAL: [
    // Medical Emergencies, Injuries & Health Center
    {
      pattern: /(medical|ambulance|hospital|doctor|nurse|clinic|health center|first aid|medicine|injury|injured|fracture|fractured|broken\s*(bone|arm|leg|hand|foot|wrist|ankle|rib)|bone\s*(got\s*)?(broken|broke)|bleeding|blood|khoon|unconscious|behosh|faint|fainted|chest pain|heart attack|breathing|asthma|saans|choking|poison|zeher|food poisoning|vomit|ulti|diarrhea|fever|bukhar|tabiyat kharab|burn injury|electrocut|snake bite|dog bite|seizure|fits|concussion)/g,
      weight: 4,
    },
  ],
  DISCIPLINARY: [
    // Violence, Assault, Ragging, Theft & Security
    {
      pattern: /(violence|assault|marpeet|fight|fighting|beating|ragging|harass|harassment|bullying|bully|abuse|molest|eve teasing|threat|threatening|stalk|stalking|weapon|knife|gun|theft|stole|stolen|chori|robbery|snatch|intruder|trespass|vandalism|alcohol|drugs|indiscipline|security breach|police)/g,
      weight: 4,
    },
  ],
};

const CRITICAL_PATTERNS = [
  /(dead|mara hua|mari hui|mouse|chuha|rat|lizard|chipkali|cockroach|insect|keeda|keede|worm|maggot|frog|snake)/,
  /(contaminat|poison|zeher|rotten|spoil|stale|mold|fungus|vomit|ulti|diarrhea|sick|tabiyat kharab|food poisoning)/,
  /(spark|fire|aag|smoke|burn|shock|karant|short circuit|gas leak|lpg|explosion|blast|flood|burst|collapse)/,
  /(emergency|urgent|medical|ambulance|blood|bleeding|khoon|unconscious|behosh|faint|injury|injured|fracture|fractured|broken\s*(bone|arm|leg|hand|foot|wrist|ankle)|bone\s*(got\s*)?(broken|broke)|chest\s*pain|heart\s*attack|breathing|suicide)/,
  /(ragging|harass|assault|marpeet|threat|stalk|abuse|molest|security|intruder|danger|weapon|knife|gun|robbery)/,
  /(tomorrow|today).*(exam|hall ticket|admit card)|(exam|hall ticket|admit card).*(tomorrow|today)/,
];

const HIGH_PATTERNS = [
  /(broken|toota|tuta|not working|stopped working|down|outage|since yesterday|days|no water|paani nahi|pani nahi|no power|bijli nahi|blackout|no internet|no wifi)/,
  /(leaking|overflow|clogged|choked|undercooked|raw|dirty|ganda|kachra|smell|stink|badbu|unhygienic|locked out|kharab hai|band hai|bedbug|mosquito)/,
  /(wrong.*subject|missing.*code|cannot login|blocked|detained|debarred)/,
];

const LOW_PATTERNS = [
  /(request|suggestion|feedback|slow|minor|clean|dust|paint|upgrade|feature|polish)/,
];

/**
 * Removes negated phrases (e.g. "no fire", "not urgent", "not an emergency")
 * before evaluating severity patterns so false alarms don't trigger Critical.
 */
function stripNegatedPhrases(lower) {
  return lower.replace(
    /\b(no|not|never|without|neither|nor)\s+(an?\s+|any\s+)?[a-z]+(\s+(?:or|nor|and)\s+(?:an?\s+)?[a-z]+)*/g,
    " "
  );
}

export function keywordClassify(text) {
  const lower = text.toLowerCase();
  const severityText = stripNegatedPhrases(lower);

  // 1. Weighted Category Scoring (picks highest-scoring department)
  let category = "MAINTENANCE";
  let bestScore = 0;

  for (const [dept, rules] of Object.entries(CATEGORY_RULES)) {
    let score = 0;
    for (const { pattern, weight } of rules) {
      const matches = lower.match(pattern);
      if (matches) {
        score += matches.length * weight;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      category = dept;
    }
  }

  // 2. Multi-Tier Severity Classification (using negation-stripped text)
  let severity = "Medium";
  let reasoning = "Moderate issue matched via offline rule engine.";

  if (CRITICAL_PATTERNS.some((rx) => rx.test(severityText))) {
    severity = "Critical";
    reasoning = "Matched critical health, safety, biohazard, or urgent exam rule.";
  } else if (HIGH_PATTERNS.some((rx) => rx.test(severityText))) {
    severity = "High";
    reasoning = "Matched major service disruption or facility failure rule.";
  } else if (LOW_PATTERNS.some((rx) => rx.test(severityText))) {
    severity = "Low";
    reasoning = "Matched minor request or suggestion rule.";
  }

  const summary =
    text.length > 55 ? text.slice(0, 52).trim() + "..." : text.trim();

  const emergencyType = detectEmergencyType(text);
  return { category, severity, summary, reasoning, emergencyType, source: "Smart Rule Engine" };
}

const TRIAGE_PROMPT = (text) => `You are a Senior Campus Triage & Risk-Assessment Agent for a college student portal.
Carefully think through the real-world consequences and select the exact responsible department:

Department routing rules:
- "MEDICAL": Medical emergencies, injuries, broken bones, bleeding, fainting, illness, food poisoning symptoms, ambulance, clinic, or health center needs.
- "DISCIPLINARY": Violence, assault, physical fights, ragging, harassment, bullying, threats, theft/robbery, weapons, trespassing, vandalism, or campus security/indiscipline.
- "MAINTENANCE": Physical repairs, cleaning/housekeeping, plumbing, water coolers, washrooms, electrical fixtures, fans/AC, lifts, doors, benches, and civil upkeep.
- "IT": IT services not working, Wi-Fi/LAN outages, college portal/website/ERP down, login/password/OTP/email issues, lab hardware, AND administrative documentation (roll number assignment, ID cards, document submission/verification, portal records).
- "EXAM": Exams, hall tickets, admit cards, marksheets, grades, revaluation, timetables, syllabus, attendance, AND academic/teacher/faculty/class/subject issues.
- "HOSTEL": Hostel mess/food quality, hostel rooms, warden, curfew, outpass, laundry, and hostel pests.

Severity rubric:
- "Critical": Immediate health/medical emergency, biohazard/contaminated food, violence/assault/ragging/weapons, fire/electrical danger, mass outage, or exam-blocking emergency.
- "High": Major disruption (service down, leaking water, undercooked food, broken essential facility, theft) needing same-day action.
- "Medium": Moderate inconvenience with a workaround.
- "Low": Minor request, suggestion, or cosmetic issue.

Return ONLY valid JSON (no markdown):
{"category": "IT" | "HOSTEL" | "EXAM" | "MAINTENANCE" | "DISCIPLINARY" | "MEDICAL", "severity": "Low" | "Medium" | "High" | "Critical", "summary": "max 8 words summary", "reasoning": "one short sentence"}

Student Query: "${text}"`;

async function callGeminiModel(model, apiKey, text) {
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller?.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: TRIAGE_PROMPT(text) }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!response.ok) {
      throw new Error(`Gemini ${model} HTTP ${response.status}`);
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleaned = rawText.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(cleaned);
    if (!parsed?.category || !parsed?.severity) {
      throw new Error("Incomplete Gemini JSON");
    }
    return parsed;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const MODEL_CHAIN = [
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro Agent" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash Agent" },
  { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash Agent" },
  { id: "gemini-2.0-flash-lite", label: "Gemini 2.0 Flash-Lite Agent" },
];

// Primary Smart Triage Agent:
// Gemini 2.5 Pro -> Gemini 2.5 Flash -> Gemini 2.0 Flash -> Gemini 2.0 Flash-Lite -> Weighted Rule Engine
export async function classifyQuery(text) {
  const apiKey =
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_GEMINI_API_KEY) ||
    (typeof process !== "undefined" &&
      (process.env?.GEMINI_API_KEY || process.env?.VITE_GEMINI_API_KEY)) ||
    "";
  const ruleCheck = keywordClassify(text);
  const isBrowserOffline =
    typeof navigator !== "undefined" && navigator.onLine === false;

  if (!apiKey || isBrowserOffline) {
    return ruleCheck;
  }

  for (const model of MODEL_CHAIN) {
    try {
      const parsed = await callGeminiModel(model.id, apiKey, text);
      // Safety escalation guard: never downgrade a Critical rule-engine hazard
      const finalSeverity =
        ruleCheck.severity === "Critical" ? "Critical" : parsed.severity;

      return {
        category: parsed.category,
        severity: finalSeverity,
        summary: parsed.summary || text.slice(0, 50),
        reasoning: parsed.reasoning || ruleCheck.reasoning,
        emergencyType: ruleCheck.emergencyType,
        source: model.label,
      };
    } catch {
      // Try next fallback model in chain
    }
  }

  return ruleCheck;
}