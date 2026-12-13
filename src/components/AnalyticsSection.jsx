import { DEPARTMENTS } from "../../department.js";
import { getSlaStatus } from "../utils/sla.js";
import { SEVERITY_STYLES } from "../utils/ticketStyles.js";

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function escapeCsv(value) {
  const str = String(value ?? "").replace(/"/g, '""');
  return `"${str}"`;
}

export default function AnalyticsSection({ tickets }) {
  const total = tickets.length;
  const openCount = tickets.filter((t) => t.status === "Open").length;
  const inProgressCount = tickets.filter(
    (t) => t.status === "In Progress"
  ).length;
  const resolvedCount = tickets.filter((t) => t.status === "Resolved").length;
  const resolutionRate = total > 0 ? Math.round((resolvedCount / total) * 100) : 0;

  const breachedCount = tickets.filter(
    (t) => getSlaStatus(t).isBreached
  ).length;

  const ratedTickets = tickets.filter((t) => typeof t.rating === "number" && t.rating > 0);
  const avgRating =
    ratedTickets.length > 0
      ? (
          ratedTickets.reduce((s, t) => s + t.rating, 0) / ratedTickets.length
        ).toFixed(1)
      : "—";

  const operationalDepts = Object.values(DEPARTMENTS).filter(
    (d) => d.key !== "DEAN"
  );

  const severityCounts = ["Critical", "High", "Medium", "Low"].map((sev) => ({
    severity: sev,
    count: tickets.filter((t) => t.severity === sev).length,
  }));

  function handleExportCsv() {
    const headers = [
      "ID",
      "Student",
      "Department",
      "Severity",
      "Status",
      "Upvotes",
      "Rating",
      "Summary",
      "CreatedAt",
    ];
    const rows = tickets.map((t) =>
      [
        t.id,
        t.studentName,
        DEPARTMENTS[t.category]?.name || t.category,
        t.severity,
        t.status,
        t.upvotes ?? 0,
        t.rating ?? "",
        t.summary,
        t.createdAt,
      ]
        .map(escapeCsv)
        .join(",")
    );
    downloadFile(
      [headers.join(","), ...rows].join("\n"),
      "student-portal-tickets.csv",
      "text/csv;charset=utf-8;"
    );
  }

  function handleExportJson() {
    downloadFile(
      JSON.stringify(tickets, null, 2),
      "student-portal-tickets.json",
      "application/json"
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Export */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.09)] ring-1 ring-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
              Campus Insights
            </span>
            <h2 className="mt-2 text-xl font-bold text-slate-900">
              Analytics &amp; SLA Performance
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Real-time overview of ticket volume, SLA compliance, and
              department resolution rates.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-white"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="cursor-pointer rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-600"
            >
              Export JSON
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5">
            <p className="text-xs font-medium text-slate-500">Total Tickets</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{total}</p>
          </div>
          <div className="rounded-xl border border-rose-200/60 bg-rose-50/70 p-3.5">
            <p className="text-xs font-medium text-rose-700">Open</p>
            <p className="mt-1 text-2xl font-bold text-rose-900">{openCount}</p>
          </div>
          <div className="rounded-xl border border-amber-200/60 bg-amber-50/70 p-3.5">
            <p className="text-xs font-medium text-amber-700">In Progress</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">
              {inProgressCount}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200/60 bg-emerald-50/70 p-3.5">
            <p className="text-xs font-medium text-emerald-700">
              Resolution Rate
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-900">
              {resolutionRate}%
            </p>
          </div>
          <div className="rounded-xl border border-rose-300/60 bg-rose-50/90 p-3.5">
            <p className="text-xs font-medium text-rose-800">SLA Breached</p>
            <p className="mt-1 text-2xl font-bold text-rose-950">
              {breachedCount}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-200/60 bg-indigo-50/70 p-3.5">
            <p className="text-xs font-medium text-indigo-700">Avg Rating</p>
            <p className="mt-1 text-2xl font-bold text-indigo-950">
              {avgRating === "—" ? "—" : `${avgRating} ★`}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Department Breakdown */}
        <section className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)] ring-1 ring-white lg:col-span-8">
          <h3 className="text-base font-semibold text-slate-900">
            Department Breakdown
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Ticket load, SLA target, and resolution progress by department
          </p>

          <div className="mt-4 space-y-3">
            {operationalDepts.map((dept) => {
              const deptTickets = tickets.filter(
                (t) => t.category === dept.key
              );
              const dTotal = deptTickets.length;
              const dResolved = deptTickets.filter(
                (t) => t.status === "Resolved"
              ).length;
              const dBreached = deptTickets.filter(
                (t) => getSlaStatus(t).isBreached
              ).length;
              const pct = dTotal > 0 ? Math.round((dResolved / dTotal) * 100) : 0;

              return (
                <div
                  key={dept.key}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {dept.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        POC: {dept.pocName} · SLA: {dept.slaHours}h
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200/70">
                        {dTotal} total
                      </span>
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-emerald-200/60">
                        {dResolved} resolved ({pct}%)
                      </span>
                      {dBreached > 0 && (
                        <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 ring-1 ring-rose-200/70">
                          {dBreached} overdue
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Severity Distribution */}
        <section className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)] ring-1 ring-white lg:col-span-4">
          <h3 className="text-base font-semibold text-slate-900">
            Severity Distribution
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Share of tickets across priority tiers
          </p>

          <div className="mt-4 space-y-3">
            {severityCounts.map(({ severity, count }) => {
              const pct = total > 0 ? Math.round((count / total) * 100) : 0;
              return (
                <div
                  key={severity}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                        SEVERITY_STYLES[severity] || SEVERITY_STYLES.Medium
                      }`}
                    >
                      {severity}
                    </span>
                    <span className="text-xs font-semibold text-slate-700">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className="h-full rounded-full bg-slate-700 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}