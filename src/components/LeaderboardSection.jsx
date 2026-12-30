import { useMemo, useState } from "react";
import { DEPARTMENTS } from "../../department.js";
import { classifyQuery } from "../../classifier.js";
import { getSlaStatus } from "../utils/sla.js";
import {
  SEVERITY_OPTIONS,
  rankByCriticality,
  rankByUpvotes,
} from "../utils/leaderboard.js";
import {
  SEVERITY_STYLES,
  STATUS_STYLES,
  formatRelativeTime,
} from "../utils/ticketStyles.js";

const PAGE_SIZE = 6;

const RANK_BADGE_STYLES = {
  1: "border-amber-300/80 bg-amber-50 text-amber-800 shadow-2xs",
  2: "border-slate-300/80 bg-slate-100 text-slate-700 shadow-2xs",
  3: "border-orange-300/80 bg-orange-50 text-orange-800 shadow-2xs",
};

const RANK_LABELS = {
  1: "🥇 1st",
  2: "🥈 2nd",
  3: "🥉 3rd",
};

function getOrdinalRank(rank) {
  if (RANK_LABELS[rank]) return RANK_LABELS[rank];
  const mod100 = rank % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}

export default function LeaderboardSection({
  tickets,
  userVotes = {},
  unlockedDepts = {},
  onUpvoteTicket,
  onUpdateTicket,
  onNavigateToDept,
  deptPhones = {},
}) {
  const [boardType, setBoardType] = useState("UPVOTED"); // "UPVOTED" | "CRITICAL"
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [reevaluating, setReevaluating] = useState(false);

  const isAnyAdminUnlocked =
    Boolean(unlockedDepts.DEAN) ||
    Object.values(unlockedDepts).some(Boolean);

  function canManageTicket(ticket) {
    return Boolean(unlockedDepts.DEAN || unlockedDepts[ticket.category]);
  }

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (deptFilter !== "ALL" && t.category !== deptFilter) return false;
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (severityFilter !== "ALL" && t.severity !== severityFilter) return false;
      return true;
    });
  }, [tickets, deptFilter, statusFilter, severityFilter]);

  const rankedTickets = useMemo(() => {
    return boardType === "UPVOTED"
      ? rankByUpvotes(filteredTickets)
      : rankByCriticality(filteredTickets);
  }, [filteredTickets, boardType]);

  const totalPages = Math.max(1, Math.ceil(rankedTickets.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedTickets = rankedTickets.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const selectedTicket =
    tickets.find((t) => t.id === selectedTicketId) || null;

  const criticalUnresolvedCount = tickets.filter(
    (t) => t.severity === "Critical" && t.status !== "Resolved"
  ).length;
  const totalUpvotes = tickets.reduce((sum, t) => sum + (t.upvotes || 0), 0);

  function handleFilterChange(setter, value) {
    setter(value);
    setPage(1);
  }

  return (
    <div className="space-y-6">
      {/* Header & Board Switcher */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.09)] ring-1 ring-white">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
                Issue Prioritization
              </span>
              {isAnyAdminUnlocked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                  <span>🔓</span>
                  <span>Admin Controls Enabled</span>
                </span>
              )}
            </div>
            <h2 className="mt-2 text-xl font-bold text-slate-900">
              Campus Issue Leaderboards
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Compare issues by community support (upvotes) or administrative
              urgency (severity, status, and SLA).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:flex">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-2.5">
              <p className="text-[11px] font-medium text-indigo-700">
                Total Upvotes
              </p>
              <p className="text-lg font-bold text-indigo-950">
                {totalUpvotes}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200/70 bg-rose-50/75 px-4 py-2.5">
              <p className="text-[11px] font-medium text-rose-700">
                Critical Unresolved
              </p>
              <p className="text-lg font-bold text-rose-950">
                {criticalUnresolvedCount}
              </p>
            </div>
          </div>
        </div>

        {/* Two Distinct Leaderboard Tabs */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setBoardType("UPVOTED");
              setPage(1);
            }}
            className={`flex cursor-pointer items-center justify-between rounded-2xl border p-4 text-left transition-all ${
              boardType === "UPVOTED"
                ? "border-indigo-300/80 bg-indigo-50/80 shadow-sm ring-1 ring-indigo-200/70"
                : "border-slate-200/80 bg-slate-50/60 hover:bg-white"
            }`}
          >
            <div>
              <p className="text-sm font-bold text-slate-900">
                🔥 Most Upvoted Issues
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Ranked by total student support &amp; upvotes
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                boardType === "UPVOTED"
                  ? "bg-white text-indigo-700 ring-1 ring-indigo-200"
                  : "bg-slate-200/70 text-slate-600"
              }`}
            >
              Popularity
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBoardType("CRITICAL");
              setPage(1);
            }}
            className={`flex cursor-pointer items-center justify-between rounded-2xl border p-4 text-left transition-all ${
              boardType === "CRITICAL"
                ? "border-rose-300/80 bg-rose-50/80 shadow-sm ring-1 ring-rose-200/70"
                : "border-slate-200/80 bg-slate-50/60 hover:bg-white"
            }`}
          >
            <div>
              <p className="text-sm font-bold text-slate-900">
                🚨 Most Critical Issues
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Ranked by severity, unresolved urgency &amp; SLA
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                boardType === "CRITICAL"
                  ? "bg-white text-rose-700 ring-1 ring-rose-200"
                  : "bg-slate-200/70 text-slate-600"
              }`}
            >
              Urgency
            </span>
          </button>
        </div>

        {/* Filters */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="lb-dept-filter"
              className="mb-1 block text-xs font-medium text-slate-500"
            >
              Department
            </label>
            <select
              id="lb-dept-filter"
              value={deptFilter}
              onChange={(e) => handleFilterChange(setDeptFilter, e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-400 focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Departments</option>
              {Object.values(DEPARTMENTS)
                .filter((d) => d.key !== "DEAN")
                .map((dept) => (
                  <option key={dept.key} value={dept.key}>
                    {dept.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="lb-status-filter"
              className="mb-1 block text-xs font-medium text-slate-500"
            >
              Resolution Status
            </label>
            <select
              id="lb-status-filter"
              value={statusFilter}
              onChange={(e) =>
                handleFilterChange(setStatusFilter, e.target.value)
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-400 focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolved">Resolved</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="lb-severity-filter"
              className="mb-1 block text-xs font-medium text-slate-500"
            >
              Severity Level
            </label>
            <select
              id="lb-severity-filter"
              value={severityFilter}
              onChange={(e) =>
                handleFilterChange(setSeverityFilter, e.target.value)
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-400 focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Severities</option>
              {SEVERITY_OPTIONS.map((sev) => (
                <option key={sev} value={sev}>
                  {sev}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Ranked Issues List */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)] ring-1 ring-white">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">
            {boardType === "UPVOTED"
              ? "Most Upvoted Issues"
              : "Most Critical Issues"}{" "}
            ({rankedTickets.length})
          </h3>
          <span className="text-xs text-slate-500">
            Click any issue for full details
          </span>
        </div>

        {paginatedTickets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center text-sm text-slate-500">
            No issues match the selected filters.
          </div>
        ) : (
          <div className="space-y-3">
            {paginatedTickets.map((ticket, index) => {
              const rank = (safePage - 1) * PAGE_SIZE + index + 1;
              const isTopThree = rank <= 3;
              const deptName =
                DEPARTMENTS[ticket.category]?.name || ticket.category;
              const hasVoted = Boolean(userVotes[ticket.id]);
              const isAuthorized = canManageTicket(ticket);
              const sla = getSlaStatus(ticket);

              return (
                <article
                  key={ticket.id}
                  data-testid={`lb-item-${ticket.id}`}
                  onClick={() => setSelectedTicketId(ticket.id)}
                  className={`cursor-pointer rounded-xl border p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                    rank === 1
                      ? "border-amber-200/90 bg-gradient-to-r from-amber-50/55 via-white to-white"
                      : rank === 2
                      ? "border-slate-300/80 bg-gradient-to-r from-slate-50/80 via-white to-white"
                      : rank === 3
                      ? "border-orange-200/80 bg-gradient-to-r from-orange-50/45 via-white to-white"
                      : "border-slate-200/80 bg-white"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-10 min-w-[3.25rem] shrink-0 items-center justify-center rounded-xl border px-2 text-xs font-bold ${
                          isTopThree
                            ? RANK_BADGE_STYLES[rank]
                            : "border-slate-200 bg-slate-50 text-slate-600"
                        }`}
                      >
                        {getOrdinalRank(rank)}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
                            {ticket.id}
                          </span>
                          <span className="rounded-md border border-indigo-100 bg-indigo-50/80 px-2 py-0.5 text-xs font-medium text-indigo-700">
                            {deptName}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                              SEVERITY_STYLES[ticket.severity] ||
                              SEVERITY_STYLES.Medium
                            }`}
                          >
                            {ticket.severity}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                              STATUS_STYLES[ticket.status] || STATUS_STYLES.Open
                            }`}
                          >
                            {ticket.status}
                          </span>
                          {!sla.isResolved && (
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] ${sla.badgeClass}`}
                            >
                              ⏱ {sla.label}
                            </span>
                          )}
                        </div>

                        <h4 className="mt-1.5 text-sm font-semibold text-slate-900">
                          {ticket.summary}
                        </h4>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                          {ticket.queryText}
                        </p>
                        <p className="mt-1.5 text-[11px] text-slate-400">
                          Submitted {formatRelativeTime(ticket.createdAt)} (
                          {new Date(ticket.createdAt).toLocaleDateString()})
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-2 self-end sm:self-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isAuthorized && (
                        <button
                          type="button"
                          onClick={() => onNavigateToDept(ticket.category)}
                          className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-white"
                        >
                          Manage →
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onUpvoteTicket(ticket.id)}
                        aria-label={`Upvote ${ticket.id} on leaderboard`}
                        aria-pressed={hasVoted}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-2xs transition ${
                          hasVoted
                            ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                            : "border-slate-200/80 bg-slate-50/80 text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/80 hover:text-indigo-700"
                        }`}
                      >
                        <span>{hasVoted ? "✓" : "▲"}</span>
                        <span>{ticket.upvotes}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
            <span>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Issue Detail Modal */}
      {selectedTicket && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-ticket-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          onClick={() => setSelectedTicketId(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
                  {selectedTicket.id}
                </span>
                <span className="rounded-md border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                  {DEPARTMENTS[selectedTicket.category]?.name ||
                    selectedTicket.category}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicketId(null)}
                aria-label="Close issue details"
                className="cursor-pointer rounded-lg px-2 py-1 text-sm font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <h3
              id="modal-ticket-title"
              className="mt-3 text-lg font-bold text-slate-900"
            >
              {selectedTicket.summary}
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              {selectedTicket.queryText}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-md border px-2 py-0.5 font-medium ${
                  SEVERITY_STYLES[selectedTicket.severity] ||
                  SEVERITY_STYLES.Medium
                }`}
              >
                Severity: {selectedTicket.severity}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 font-medium ${
                  STATUS_STYLES[selectedTicket.status] || STATUS_STYLES.Open
                }`}
              >
                Status: {selectedTicket.status}
              </span>
              <span className="text-slate-500">
                Submitted:{" "}
                {new Date(selectedTicket.createdAt).toLocaleString()}
              </span>
            </div>

            {/* Authorized Admin Controls Only */}
            {canManageTicket(selectedTicket) ? (
              <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Authorized Admin Controls
                </p>
                {(deptPhones[selectedTicket.id] || selectedTicket.studentPhone) && (
                  <p className="text-xs text-slate-700">
                    Student Contact:{" "}
                    <a
                      href={`tel:${(deptPhones[selectedTicket.id] || selectedTicket.studentPhone).replace(/[^+\d]/g, "")}`}
                      className="font-semibold text-indigo-600 hover:underline"
                    >
                      📞 {deptPhones[selectedTicket.id] || selectedTicket.studentPhone}
                    </a>
                  </p>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="modal-severity"
                      className="mb-1 block text-xs font-medium text-slate-700"
                    >
                      Update Severity
                    </label>
                    <select
                      id="modal-severity"
                      value={selectedTicket.severity}
                      onChange={(e) =>
                        onUpdateTicket(selectedTicket.id, {
                          severity: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                    >
                      {SEVERITY_OPTIONS.map((sev) => (
                        <option key={sev} value={sev}>
                          {sev}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="modal-status"
                      className="mb-1 block text-xs font-medium text-slate-700"
                    >
                      Update Status
                    </label>
                    <select
                      id="modal-status"
                      value={selectedTicket.status}
                      onChange={(e) =>
                        onUpdateTicket(selectedTicket.id, {
                          status: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                    >
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>
                </div>

                {selectedTicket.remark && (
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">
                      Remarks:
                    </span>
                    <p className="mt-1 whitespace-pre-line">
                      {selectedTicket.remark}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={reevaluating}
                    onClick={async () => {
                      setReevaluating(true);
                      try {
                        const res = await classifyQuery(selectedTicket.queryText);
                        await onUpdateTicket(selectedTicket.id, {
                          severity: res.severity,
                          source: res.source,
                        });
                      } finally {
                        setReevaluating(false);
                      }
                    }}
                    className="cursor-pointer rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
                  >
                    {reevaluating ? "Re-evaluating..." : "↻ Re-evaluate Severity"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cat = selectedTicket.category;
                      setSelectedTicketId(null);
                      onNavigateToDept(cat);
                    }}
                    className="cursor-pointer rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-700"
                  >
                    Open {selectedTicket.category} Dashboard →
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-5 rounded-xl border border-slate-200/70 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
                🔒 Unlock the{" "}
                <span className="font-semibold">{selectedTicket.category}</span>{" "}
                or <span className="font-semibold">DEAN</span> tab to update
                severity, status, or view internal department remarks.
              </p>
            )}

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => onUpvoteTicket(selectedTicket.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  userVotes[selectedTicket.id]
                    ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50"
                }`}
              >
                <span>
                  {userVotes[selectedTicket.id]
                    ? "✓ Upvoted (Click to remove)"
                    : "▲ Upvote Issue"}
                </span>
                <span className="rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">
                  {selectedTicket.upvotes}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedTicketId(null)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}