import { DEPARTMENTS } from "../../department.js";

function formatDuration(ms) {
  const totalMins = Math.max(1, Math.floor(Math.abs(ms) / 60000));
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

/**
 * Computes SLA countdown / breach state for a ticket using DEPARTMENTS[category].slaHours.
 */
export function getSlaStatus(ticket, nowMs = Date.now()) {
  if (!ticket || ticket.status === "Resolved") {
    return {
      isResolved: true,
      isBreached: false,
      label: "SLA Met / Closed",
      badgeClass: "border-emerald-200/70 bg-emerald-50/80 text-emerald-700",
    };
  }

  const slaHours = DEPARTMENTS[ticket.category]?.slaHours ?? 12;
  const createdMs = new Date(ticket.createdAt).getTime();
  const deadlineMs = createdMs + slaHours * 3600 * 1000;
  const remainingMs = deadlineMs - nowMs;

  if (remainingMs <= 0) {
    return {
      isResolved: false,
      isBreached: true,
      label: `Overdue by ${formatDuration(remainingMs)}`,
      badgeClass: "border-rose-300/80 bg-rose-50 text-rose-700 font-semibold",
    };
  }

  const isUrgent = remainingMs <= 2 * 3600 * 1000;
  return {
    isResolved: false,
    isBreached: false,
    label: `${formatDuration(remainingMs)} left`,
    badgeClass: isUrgent
      ? "border-amber-200/80 bg-amber-50/90 text-amber-800"
      : "border-sky-200/70 bg-sky-50/70 text-sky-700",
  };
}