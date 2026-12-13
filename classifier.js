// Offline / Instant Fail-Safe Keyword Classifier
export function keywordClassify(text) {
  const lower = text.toLowerCase();

  // 1. Detect Category
  let category = "MAINTENANCE";
  if (/(wifi|wi-fi|internet|network|router|projector|portal|login|computer|lab pc|lan)/.test(lower)) {
    category = "IT";
  } else if (/(exam|hall ticket|admit card|marks|grade|attendance|subject|syllabus|result|revaluation)/.test(lower)) {
    category = "EXAM";
  } else if (/(hostel|mess|food|warden|roommate|canteen|laundry|bed|curfew|dinner|lunch)/.test(lower)) {
    category = "HOSTEL";
  } else if (/(water|leak|spark|electric|fan|ac|light|plumber|washroom|toilet|broken|door)/.test(lower)) {
    category = "MAINTENANCE";
  }

  // 2. Detect Severity
  let severity = "Medium";
  if (/(spark|fire|shock|emergency|tomorrow|urgent|medical|ragging|flood|burst|danger)/.test(lower)) {
    severity = "Critical";
  } else if (/(broken|not working|down|since yesterday|leaking|no water|no power|undercooked)/.test(lower)) {
    severity = "High";
  } else if (/(request|suggestion|slow|minor|clean|dust)/.test(lower)) {
    severity = "Low";
  }

  const summary = text.length > 55 ? text.slice(0, 52).trim() + "..." : text.trim();

  return { category, severity, summary, source: "Smart Rule Engine" };
}

// Primary AI Classifier (Gemini Free Tier) with Automatic Fallback
export async function classifyQuery(text) {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

  if (!apiKey) {
    return keywordClassify(text);
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Classify this college student issue into JSON only (no markdown):
                  {"category": "IT" | "HOSTEL" | "EXAM" | "MAINTENANCE", "severity": "Low" | "Medium" | "High" | "Critical", "summary": "max 8 words summary"}
                  Student Query: "${text}"`,
                },
              ],
            },
          ],
        }),
      }
    );

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleaned = rawText.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(cleaned);

    if (parsed.category && parsed.severity) {
      return {
        category: parsed.category,
        severity: parsed.severity,
        summary: parsed.summary || text.slice(0, 50),
        source: "Gemini AI Triage",
      };
    }
    return keywordClassify(text);
  } catch (err) {
    return keywordClassify(text);
  }
}