// Offline / Instant Fail-Safe Keyword Classifier (Upgraded Safety & Hygiene Rules)
export function keywordClassify(text) {
  const lower = text.toLowerCase();

  // 1. Detect Category
  let category = "MAINTENANCE";
  if (/(wifi|wi-fi|internet|network|router|projector|portal|login|computer|lab pc|lan)/.test(lower)) {
    category = "IT";
  } else if (/(exam|hall ticket|admit card|marks|grade|attendance|subject|syllabus|result|revaluation)/.test(lower)) {
    category = "EXAM";
  } else if (/(hostel|mess|food|warden|roommate|canteen|laundry|bed|curfew|dinner|lunch|breakfast|meal|kitchen|plate)/.test(lower)) {
    category = "HOSTEL";
  } else if (/(water|leak|spark|electric|fan|ac|light|plumber|washroom|toilet|broken|door)/.test(lower)) {
    category = "MAINTENANCE";
  }

  // 2. Detect Severity (Critical covers health, biohazard, safety, and urgent emergencies)
  let severity = "Medium";
  if (/(dead|mouse|rat|lizard|cockroach|insect|worm|contaminat|poison|rotten|spoil|sick|vomit|diarrhea|blood|bleeding|unconscious|spark|fire|shock|emergency|tomorrow|urgent|medical|ragging|harass|assault|flood|burst|danger|security|threat)/.test(lower)) {
    severity = "Critical";
  } else if (/(broken|not working|down|since yesterday|leaking|no water|no power|undercooked|dirty|smell|outage)/.test(lower)) {
    severity = "High";
  } else if (/(request|suggestion|slow|minor|clean|dust)/.test(lower)) {
    severity = "Low";
  }

  const summary = text.length > 55 ? text.slice(0, 52).trim() + "..." : text.trim();

  return { category, severity, summary, source: "Smart Rule Engine" };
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
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
}

// Primary Smart Triage Agent (Gemini 2.5 Pro -> Gemini 2.5 Flash -> Smart Rule Engine)
export async function classifyQuery(text) {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  const ruleCheck = keywordClassify(text);

  if (!apiKey) {
    return ruleCheck;
  }

  const models = ["gemini-2.5-pro", "gemini-2.5-flash"];
  for (const model of models) {
    try {
      const parsed = await callGeminiModel(model, apiKey, text);
      // Safety escalation guard: never downgrade a Critical rule-engine hazard
      const finalSeverity =
        ruleCheck.severity === "Critical" ? "Critical" : parsed.severity;

      return {
        category: parsed.category,
        severity: finalSeverity,
        summary: parsed.summary || text.slice(0, 50),
        reasoning: parsed.reasoning || "",
        source: model === "gemini-2.5-pro" ? "Gemini 2.5 Pro Agent" : "Gemini 2.5 Flash Agent",
      };
    } catch {
      // Try next model or fall back to rule engine
    }
  }

  return ruleCheck;
}