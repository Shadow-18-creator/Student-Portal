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
    // Plumbing, Water & Sanitation
    {
      pattern: /(water cooler|cooler|water purifier|\bro\b|drinking water|paani|pani|plumber|plumbing|pipe|tap|toti|nal|leak|leaking|seepage|tapak|overflow|flooded|washroom|toilet|bathroom|latrine|urinal|flush|commode|basin|sink|drain|naali|nali|sewage|gutter|choked|clogged|jammed|motor|pump|overhead tank|tanki)/g,
      weight: 3,
    },
    // Electrical Fixtures, Fans, AC & Power
    {
      pattern: /(fan|pankha|exhaust|\bac\b|air conditioner|cooling|thermostat|geyser|heater|light|bulb|tube|tubelight|led|switch|socket|plug|extension|mcb|fuse|tripping|generator|ups|inverter|voltage|fluctuation|spark|sparking|electric|bijli|karant|short circuit|wiring|open wire|loose wire)/g,
      weight: 2,
    },
    // Carpentry, Furniture, Civil & Lifts
    {
      pattern: /(carpenter|carpentry|wood|lakdi|door|darwaza|window|khidki|glass|sheesha|mirror|lock|tala|latch|kundi|handle|hinge|kabza|cupboard|almirah|drawer|bench|desk|chair|kursi|table|mez|podium|blackboard|whiteboard|lift|elevator|ceiling|chhat|plaster|wall|deewar|tile|floor|farsh|stair|seedhi|railing|roof|paint|whitewash)/g,
      weight: 2,
    },
    // Cleaning, Housekeeping, Garden & Grounds
    {
      pattern: /(clean|cleaning|safai|sweeper|jhadoo|mop|housekeeping|garbage|kachra|trash|dustbin|kooda|stink|badbu|smell|dirty|ganda|mud|keechad|corridor|balcony|terrace|garden|park|lawn|grass|ghaas|tree|ped|branch|parking|road|pothole|gaddha|streetlight|boundary wall|repair|fix|toota|tuta|kharab)/g,
      weight: 2,
    },
  ],
  MEDICAL: [
    // Trauma, Fractures, Bones, Cuts & Pain (English + Hinglish)
    {
      pattern: /(bone|haddi|fracture|fractured|broken\s*(bone|arm|leg|hand|foot|wrist|ankle|rib|nose|jaw|collarbone|finger|toe|neck|back|spine)|bone\s*(got\s*)?(broken|broke)|sprain|moch|dislocat|swelling|soojan|sujan|bruise|cut|wound|ghav|zakhm|bleed|bleeding|blood|khoon|stitches|tanke|head injury|sar pe chot|concussion|accident|fell down|gir gaya|gir gayi|chot|injury|injured|hurt|chest pain|seene me dard|stomach pain|pet dard)/g,
      weight: 4,
    },
    // Acute Symptoms, Illness & Poisoning
    {
      pattern: /(unconscious|behosh|faint|fainted|chakkar|dizzy|dizziness|seizure|fits|mirgi|heart attack|cardiac|stroke|breathing|breathless|saans|ghutan|suffocat|asthma|inhaler|choking|allergy|anaphylaxis|overdose|poison|zeher|food poisoning|vomit|vomiting|ulti|nausea|diarrhea|loose motion|dast|dehydrat|heatstroke|high fever|fever|bukhar|tabiyat kharab|bimar|sick|migraine|low bp|panic attack|suicide|self harm|khudkushi)/g,
      weight: 4,
    },
    // Burns, Bites & Medical Facilities
    {
      pattern: /(burn injury|burned|jal gaya|scald|acid burn|electric shock|electrocut|snake bite|saamp|dog bite|kutta|rabies|medical|ambulance|hospital|doctor|nurse|clinic|dispensary|infirmary|health center|sickbay|first aid|medicine|dawai|dava|injection|bandage|patti|oxygen|stretcher|wheelchair|casualty)/g,
      weight: 4,
    },
  ],
  DISCIPLINARY: [
    // Violence, Assault, Fights, Ragging & Harassment (English + Hinglish)
    {
      pattern: /(violence|violent|assault|attack|hamla|marpeet|maara|peeta|beat|beating|slap|thappad|punch|fight|fighting|jhagda|ladai|brawl|riot|clash|bullying|bully|ragging|harass|harassment|torture|molest|molestation|eve teasing|chedkhani|chhedkhani|badtameezi|misbehave|stalk|stalking|peecha|threat|threaten|dhamki|blackmail|extortion|kidnap|abduct)/g,
      weight: 4,
    },
    // Theft, Weapons, Trespassing & Campus Misconduct
    {
      pattern: /(theft|thief|chor|chori|stole|stolen|stealing|robbery|loot|snatch|snatching|missing laptop|missing phone|missing wallet|missing bag|missing cycle|missing bike|break in|tala toda|weapon|knife|chaku|gun|bandook|pistol|danda|intruder|trespass|trespassing|outsider|vandalism|todfod|tod phod|alcohol|sharab|drunk|nasha|drugs|ganja|indiscipline|misconduct|proctor|police|security breach)/g,
      weight: 4,
    },
  ],
};

const CRITICAL_PATTERNS = [
  /(dead|mara hua|mari hui|mouse|chuha|rat|lizard|chipkali|cockroach|insect|keeda|keede|worm|maggot|frog|snake)/,
  /(contaminat|poison|zeher|rotten|spoil|stale|mold|fungus|vomit|ulti|diarrhea|loose motion|dast|sick|tabiyat kharab|food poisoning)/,
  /(spark|fire|aag|smoke|dhua|burn|shock|karant|short circuit|gas leak|lpg|explosion|blast|flood|burst|collapse)/,
  /(emergency|urgent|medical|ambulance|blood|bleeding|khoon|unconscious|behosh|faint|injury|injured|fracture|fractured|broken\s*(bone|arm|leg|hand|foot|wrist|ankle|rib)|bone\s*(got\s*)?(broken|broke)|haddi|seizure|fits|mirgi|chest\s*pain|heart\s*attack|breathing|saans|choking|snake\s*bite|suicide|khudkushi)/,
  /(ragging|harass|assault|violence|attack|hamla|marpeet|beat|beating|jhagda|ladai|threat|dhamki|stalk|abuse|molest|chedkhani|security|intruder|danger|weapon|knife|chaku|gun|robbery|loot|kidnap)/,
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
Understand plain English and Hinglish (e.g., "haddi toot gayi", "marpeet", "paani nahi", "chori") and route to the SINGLE most appropriate department:

Department routing rules & boundaries:
1. "MEDICAL": Any medical emergency, injury, broken bone, sprain, bleeding, fainting, dizziness, fever, food poisoning, seizure, burn, bite, ambulance, doctor, medicine, or campus health center request.
2. "DISCIPLINARY": Violence, assault, physical fights, ragging, bullying, harassment, eve-teasing, threats, blackmail, theft/robbery, weapons, trespassing, vandalism, alcohol/drugs, or campus security/indiscipline.
3. "MAINTENANCE": Physical repair and upkeep — plumbing, water coolers, washrooms, electrical fixtures (fans, AC, lights, MCB, wiring), carpentry (doors, windows, locks, benches, cupboards), lifts, civil repairs, cleaning/housekeeping, garbage, gardens/lawns, and campus roads/streetlights.
4. "IT": IT services not working (Wi-Fi, LAN, router), college portal/website/ERP/LMS down, login/password/OTP/Outlook email errors, lab hardware/projectors/printers, AND administrative documentation/records (roll number assignment, ID card, document submission/verification, portal record updates).
5. "EXAM": Exams, hall tickets, admit cards, marksheets, grades, CGPA, revaluation, timetables, date sheets, attendance/detained status, backlogs, AND academic/teacher/faculty/lecture/assignment/subject issues.
6. "HOSTEL": Hostel mess food quality/hygiene, hostel room allotment, warden, curfew, outpass/gate pass, laundry, and hostel pests.

Severity rubric:
- "Critical": Immediate medical/health emergency, biohazard/contaminated food, violence/assault/ragging/weapons, fire/electrical shock hazard, mass outage, or exam-blocking emergency today/tomorrow.
- "High": Major disruption (service down, leaking water, undercooked food, broken essential facility, theft, missing roll number before deadline) needing same-day action.
- "Medium": Moderate inconvenience with a temporary workaround.
- "Low": Minor request, suggestion, cosmetic paint/cleaning, or general feedback.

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