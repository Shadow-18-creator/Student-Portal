const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "has", "was",
  "are", "not", "been", "since", "near", "our", "your", "my", "in", "on", "at",
  "to", "of", "is", "it", "a", "an", "very", "please", "issue", "problem",
]);

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

/**
 * Returns up to 2 active (Open / In Progress) tickets that share meaningful
 * keywords with the student's draft query.
 */
export function findSimilarTickets(draftText, tickets) {
  const draftTokens = new Set(tokenize(draftText));
  if (draftTokens.size < 2) return [];

  const scored = [];
  for (const ticket of tickets) {
    if (ticket.status === "Resolved") continue;
    const ticketTokens = new Set(
      tokenize(`${ticket.summary || ""} ${ticket.queryText || ""}`)
    );
    let overlap = 0;
    for (const token of draftTokens) {
      if (ticketTokens.has(token)) overlap++;
    }
    if (overlap >= 2) {
      scored.push({ ticket, overlap });
    }
  }

  scored.sort((a, b) => b.overlap - a.overlap);
  return scored.slice(0, 2).map((s) => s.ticket);
}