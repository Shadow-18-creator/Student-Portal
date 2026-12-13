export const SEVERITY_STYLES = {
  Critical: "bg-rose-50 text-rose-700 border-rose-200/80",
  High: "bg-amber-50 text-amber-700 border-amber-200/80",
  Medium: "bg-sky-50 text-sky-700 border-sky-200/80",
  Low: "bg-slate-100/90 text-slate-600 border-slate-200/80",
};

export const STATUS_STYLES = {
  Open: "bg-rose-50/80 text-rose-700 border-rose-200/70",
  "In Progress": "bg-amber-50/80 text-amber-700 border-amber-200/70",
  Resolved: "bg-emerald-50/80 text-emerald-700 border-emerald-200/70",
};

export function formatRelativeTime(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}