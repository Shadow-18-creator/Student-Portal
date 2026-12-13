import { DEPARTMENTS } from "../../department.js";

export const SEVERITY_OPTIONS = ["Critical", "High", "Medium", "Low"];

const SEVERITY_WEIGHT = {
  Critical: 400,
  High: 300,
  Medium: 200,
  Low: 100,
};

/**
 * Computes a deterministic criticality score for an issue.
 * - Unresolved issues (Open / In Progress) always outrank Resolved issues.
 * - Primary urgency comes from severity (Critical > High > Medium > Low).
 * - Open issues get a slight urgency boost over In Progress (+20).
 * - Age relative to department SLA adds up to +40 urgency points.
 * - Upvotes only act as a minor tie-breaker (capped) so low-vote Critical
 *   issues still surface at the top.
 */
export function getCriticalityScore(ticket) {
  const isResolved = ticket.status === "Resolved";
  const unresolvedBase = isResolved ? 0 : 1000;
  const severityScore = SEVERITY_WEIGHT[ticket.severity] ?? 150;
  const statusUrgency = ticket.status === "Open" ? 20 : 0;

  const slaHours = DEPARTMENTS[ticket.category]?.slaHours ?? 12;
  const ageHours = Math.max(
    0,
    (Date.now() - new Date(ticket.createdAt).getTime()) / 3600000
  );
  const slaRatio = Math.min(2, ageHours / Math.max(1, slaHours));
  const slaScore = Math.round(slaRatio * 20);

  const upvoteTieBreaker = Math.min(15, (ticket.upvotes || 0) * 0.25);

  return unresolvedBase + severityScore + statusUrgency + slaScore + upvoteTieBreaker;
}

export function rankByUpvotes(tickets) {
  return [...tickets].sort((a, b) => {
    const diff = (b.upvotes || 0) - (a.upvotes || 0);
    if (diff !== 0) return diff;
    const aResolved = a.status === "Resolved" ? 1 : 0;
    const bResolved = b.status === "Resolved" ? 1 : 0;
    if (aResolved !== bResolved) return aResolved - bResolved;
    const sevDiff =
      (SEVERITY_WEIGHT[b.severity] ?? 0) - (SEVERITY_WEIGHT[a.severity] ?? 0);
    if (sevDiff !== 0) return sevDiff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function rankByCriticality(tickets) {
  return [...tickets].sort((a, b) => {
    const scoreDiff = getCriticalityScore(b) - getCriticalityScore(a);
    if (scoreDiff !== 0) return scoreDiff;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}