import { detectEmergencyType } from "./src/utils/emergencyHelplines.js";

// Weighted Multi-Signal Rule Engine (Offline Fail-Safe Classifier)
const CATEGORY_RULES = {
  IT: [
    { pattern: /(wifi|wi-fi|internet|\blan\b|network|router|bandwidth|ethernet|\bnet\b)/g, weight: 3 },
    { pattern: /(portal|login|password|account|otp|server|website|app|erp)/g, weight: 2 },
    { pattern: /(projector|computer|lab pc|printer|smartboard|hdmi|software)/g, weight: 2 },
  ],
  EXAM: [
    { pattern: /(hall ticket|admit card|exam|pariksha|revaluation|marksheet|transcript)/g, weight: 3 },
    { pattern: /(marks|grade|cgpa|sgpa|result|attendance|syllabus|backlog|supplementary)/g, weight: 2 },
    { pattern: /(subject code|elective|invigilator|seating|timetable|date sheet)/g, weight: 2 },
  ],
  HOSTEL: [
    { pattern: /(mess|food|khana|dinner|lunch|breakfast|nashta|meal|canteen|roti|chappati|sabzi|dal|chawal|rice|thali|kitchen)/g, weight: 3 },
    { pattern: /(hostel|warden|roommate|curfew|dorm|kamra|laundry|bed|mattress)/g, weight: 2 },
  ],
  MAINTENANCE: [
    { pattern: /(water cooler|paani|pani|plumber|pipe|nal|leak|leaking|washroom|toilet|drain|sewage)/g, weight: 3 },
    { pattern: /(fan|pankha|ac|air conditioner|light|bulb|tube|switch|socket|door|darwaza|window|lock|lift|elevator)/g, weight: 2 },
    { pattern: /(spark|electric|bijli|karant|short circuit|wiring|ceiling|chhat|wall|bench|chair)/g, weight: 2 },
  ],
};

const CRITICAL_PATTERNS = [
  /(dead|mara hua|mari hui|mouse|chuha|rat|lizard|chipkali|cockroach|insect|keeda|keede|worm|maggot|frog|snake)/,
  /(contaminat|poison|zeher|rotten|spoil|stale|mold|fungus|vomit|ulti|diarrhea|sick|tabiyat kharab|food poisoning)/,
  /(spark|fire|aag|smoke|burn|shock|karant|short circuit|gas leak|flood|burst|collapse)/,
  /(emergency|urgent|medical|ambulance|blood|bleeding|unconscious|faint|injury)/,
  /(ragging|harass|assault|marpeet|threat|stalk|abuse|security|intruder|danger)/,
  /(tomorrow|today).*(exam|hall ticket|admit card)|(exam|hall ticket|admit card).*(tomorrow|today)/,
];

const HIGH_PATTERNS = [
  /(broken|toota|tuta|not working|stopped working|down|outage|since yesterday|days|no water|paani nahi|pani nahi|no power|bijli nahi|blackout)/,
  /(leaking|overflow|clogged|choked|undercooked|raw|dirty|ganda|kachra|smell|stink|badbu|unhygienic|locked out|kharab hai|band hai)/,
  /(wrong.*subject|missing.*code|cannot login|blocked)/,
];

const LOW_PATTERNS = [
  /(request|suggestion|feedback|slow|minor|clean|dust|paint|upgrade|feature)/,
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
Carefully think through the real-world consequences of this issue before assigning severity:
1. Health, hygiene, or biohazard risk (e.g., dead animals, insects, contaminated/spoiled food, illness, medical issues = ALWAYS Critical).
2. Physical safety or security risk (fire, electrical sparks, structural danger, harassment, ragging = ALWAYS Critical).
3. Institutional credibility or mass student impact (e.g., hostel mess contamination affecting hundreds of students = Critical).
4. Time-critical academic impact (e.g., exam tomorrow, wrong hall ticket = Critical).

Severity rubric:
- "Critical": Immediate health/hygiene hazard, biohazard/contamination, physical danger, mass outage, or exam-blocking emergency.
- "High": Major disruption (service down, leaking water, undercooked food, broken essential facility) needing same-day action.
- "Medium": Moderate inconvenience with a workaround.
- "Low": Minor request, suggestion, or cosmetic issue.

Return ONLY valid JSON (no markdown):
{"category": "IT" | "HOSTEL" | "EXAM" | "MAINTENANCE", "severity": "Low" | "Medium" | "High" | "Critical", "summary": "max 8 words summary", "reasoning": "one short sentence"}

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