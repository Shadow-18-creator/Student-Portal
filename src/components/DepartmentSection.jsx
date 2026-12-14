import { useState } from "react";
import { DEPARTMENTS } from "../../department.js";
import TicketAttachmentImage from "./TicketAttachmentImage.jsx";
import SmsIntakePanel from "./SmsIntakePanel.jsx";
import { classifyQuery } from "../../classifier.js";
import { getSlaStatus } from "../utils/sla.js";
import {
  SEVERITY_STYLES,
  STATUS_STYLES,
  formatRelativeTime,
} from "../utils/ticketStyles.js";

const STATUS_OPTIONS = ["Open", "In Progress", "Resolved"];

const SEVERITY_PRIORITY = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
};

export default function DepartmentSection({
  department,
  tickets,
  unlockedDepts,
  onUnlock,
  onLock,
  onUpdateTicket,
  deptPhones = {},
}) {
  const [passcodeInput, setPasscodeInput] = useState("");
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [adminSearch, setAdminSearch] = useState("");
  const [remarkDrafts, setRemarkDrafts] = useState({});
  const [savedNotice, setSavedNotice] = useState({});
  const [rerouteTargets, setRerouteTargets] = useState({});
  const [expandedTimelineId, setExpandedTimelineId] = useState(null);
  const [reevaluatingId, setReevaluatingId] = useState(null);
  const [reevalMessage, setReevalMessage] = useState({});
  const [subTab, setSubTab] = useState("tickets"); // 'tickets' | 'sms'

  if (!department) {
    return null;
  }

  const isDeptDirectlyUnlocked = Boolean(unlockedDepts?.[department.key]);
  const isDeanUnlocked = Boolean(unlockedDepts?.DEAN);
  const hasAccess = isDeptDirectlyUnlocked || isDeanUnlocked;

  function handleUnlockSubmit(e) {
    e.preventDefault();
    const entered = passcodeInput.trim();

    if (!entered) {
      setError("Please enter the department passcode.");
      return;
    }

    if (entered === department.passcode) {
      setError("");
      setPasscodeInput("");
      onUnlock(department.key);
    } else {
      setError("Incorrect passcode. Please check the demo hint or contact the department POC.");
    }
  }

  function handleLockSection() {
    if (isDeptDirectlyUnlocked) {
      onLock(department.key);
    } else if (isDeanUnlocked) {
      onLock("DEAN");
    }
  }

  function handleSaveRemark(ticket) {
    const newRemark = (remarkDrafts[ticket.id] || "").trim();
    if (!newRemark) return;

    const existingRemark = (ticket.remark || "").trim();
    const combinedRemark = existingRemark
      ? `${existingRemark}\n[${department.key}] ${newRemark}`
      : `[${department.key}] ${newRemark}`;

    onUpdateTicket(ticket.id, { remark: combinedRemark });
    setRemarkDrafts((prev) => ({ ...prev, [ticket.id]: "" }));
    setSavedNotice((prev) => ({ ...prev, [ticket.id]: true }));
    setTimeout(() => {
      setSavedNotice((prev) => ({ ...prev, [ticket.id]: false }));
    }, 2000);
  }

  async function handleReevaluateSeverity(ticket) {
    if (reevaluatingId === ticket.id) return;
    setReevaluatingId(ticket.id);
    try {
      const result = await classifyQuery(ticket.queryText);
      const changed = result.severity !== ticket.severity;
      await onUpdateTicket(ticket.id, {
        severity: result.severity,
        source: result.source,
      });
      setReevalMessage((prev) => ({
        ...prev,
        [ticket.id]: changed
          ? `Updated to ${result.severity} (${result.source})`
          : `Confirmed ${result.severity} (${result.source})`,
      }));
    } finally {
      setReevaluatingId(null);
    }
  }

  function handleReroute(ticket) {
    const targetDept = rerouteTargets[ticket.id];
    if (!targetDept || targetDept === ticket.category) return;

    const existingRemark = (ticket.remark || "").trim();
    const note = `[${department.key}] Re-routed from ${ticket.category} to ${targetDept}`;
    const combinedRemark = existingRemark ? `${existingRemark}\n${note}` : note;

    onUpdateTicket(ticket.id, {
      category: targetDept,
      remark: combinedRemark,
    });
  }

  if (!hasAccess) {
    return (
      <div className="mx-auto max-w-md py-4">
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-[0_14px_38px_-14px_rgba(15,23,42,0.14)] ring-1 ring-white">
          <div className="border-b border-slate-100 bg-gradient-to-b from-slate-50/90 to-white px-6 pt-6 pb-4 sm:px-8">
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50/80 px-3 py-1 text-xs font-semibold text-amber-800">
                <span>🔒</span>
                <span>Department Locked</span>
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                SLA: {department.slaHours}h
              </span>
            </div>

            <h2 className="text-xl font-bold text-slate-900">
              {department.name}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Authorized staff access only. Enter the department passcode to
              manage assigned tickets.
            </p>
          </div>

          <div className="p-6 sm:px-8">
            <div className="rounded-xl border border-slate-200/70 bg-slate-50/80 p-3.5 text-xs text-slate-600">
              <p className="font-semibold text-slate-800">
                POC: {department.pocName} ({department.pocRole})
              </p>
              <p className="mt-1">Office: {department.office}</p>
              <p className="mt-0.5">Email: {department.email}</p>
            </div>

            <form onSubmit={handleUnlockSubmit} noValidate className="mt-5 space-y-3">
              <div>
                <label
                  htmlFor={`passcode-${department.key}`}
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Department Passcode
                </label>
                <input
                  id={`passcode-${department.key}`}
                  type="password"
                  value={passcodeInput}
                  onChange={(e) => {
                    setPasscodeInput(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="Enter passcode"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 shadow-inner placeholder:text-slate-400 transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-200/80 bg-rose-50/80 px-3 py-2 text-xs font-medium text-rose-700"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="w-full cursor-pointer rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-700 active:translate-y-px"
              >
                Unlock {department.key} Dashboard
              </button>
            </form>

            <p className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-center text-xs text-indigo-700">
              Demo hint — Passcode:{" "}
              <span className="font-mono font-bold">{department.passcode}</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  const isMasterAdmin = department.key === "DEAN";
  const deptTickets = isMasterAdmin
    ? tickets
    : tickets.filter((t) => t.category === department.key);

  const breachedTickets = deptTickets.filter((t) => getSlaStatus(t).isBreached);

  const filteredTickets = deptTickets.filter((t) => {
    const matchesStatus = statusFilter === "All" ? true : t.status === statusFilter;
    const q = adminSearch.trim().toLowerCase();
    if (!q) return matchesStatus;
    const phone = (deptPhones[t.id] || t.studentPhone || "").toLowerCase();
    return (
      matchesStatus &&
      (t.id.toLowerCase().includes(q) ||
        (t.studentName || "").toLowerCase().includes(q) ||
        (t.studentEmail || "").toLowerCase().includes(q) ||
        phone.includes(q) ||
        (t.queryText || "").toLowerCase().includes(q) ||
        (t.summary || "").toLowerCase().includes(q))
    );
  });

  const sortedTickets = [...filteredTickets].sort(
    (a, b) =>
      (SEVERITY_PRIORITY[a.severity] ?? 99) -
      (SEVERITY_PRIORITY[b.severity] ?? 99)
  );

  const openCount = deptTickets.filter((t) => t.status === "Open").length;
  const inProgressCount = deptTickets.filter(
    (t) => t.status === "In Progress"
  ).length;
  const resolvedCount = deptTickets.filter(
    (t) => t.status === "Resolved"
  ).length;

  const operationalDeptKeys = Object.keys(DEPARTMENTS).filter(
    (k) => k !== "DEAN"
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.09)] ring-1 ring-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/70 bg-emerald-50/80 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                <span>🔓</span>
                <span>
                  {isDeptDirectlyUnlocked
                    ? "Unlocked"
                    : "Unlocked via Dean Access"}
                </span>
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                Target SLA: {department.slaHours} hours
              </span>
            </div>
            <h2 className="mt-2 text-xl font-bold text-slate-900">
              {department.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {department.pocName} · {department.pocRole} · {department.office}{" "}
              · {department.email}
            </p>
          </div>

          <button
            type="button"
            onClick={handleLockSection}
            className="inline-flex cursor-pointer items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-white"
          >
            <span>🔒</span>
            <span>Lock Section</span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-rose-200/60 bg-rose-50/70 p-3.5 shadow-2xs">
            <p className="text-xs font-medium text-rose-700">Open</p>
            <p className="mt-0.5 text-xl font-bold text-rose-900">{openCount}</p>
          </div>
          <div className="rounded-xl border border-amber-200/60 bg-amber-50/70 p-3.5 shadow-2xs">
            <p className="text-xs font-medium text-amber-700">In Progress</p>
            <p className="mt-0.5 text-xl font-bold text-amber-900">
              {inProgressCount}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200/60 bg-emerald-50/70 p-3.5 shadow-2xs">
            <p className="text-xs font-medium text-emerald-700">Resolved</p>
            <p className="mt-0.5 text-xl font-bold text-emerald-900">
              {resolvedCount}
            </p>
          </div>
        </div>

        {/* Dean / Department SLA Breach Auto-Escalation Banner */}
        {breachedTickets.length > 0 && (
          <div
            data-testid="sla-escalation-banner"
            className="mt-4 rounded-xl border border-rose-200/80 bg-rose-50/80 p-3.5 text-xs text-rose-900"
          >
            <p className="font-semibold">
              ⚠️ Needs Escalation ({breachedTickets.length} SLA-breached{" "}
              {breachedTickets.length === 1 ? "ticket" : "tickets"})
            </p>
            <p className="mt-1 text-rose-800">
              Overdue:{" "}
              {breachedTickets
                .map((t) => `${t.id} (${t.category} · ${getSlaStatus(t).label})`)
                .join(", ")}
            </p>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_10px_28px_-12px_rgba(15,23,42,0.08)] ring-1 ring-white sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab("tickets")}
              className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                subTab === "tickets"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-white"
              }`}
            >
              {isMasterAdmin ? "All Campus Tickets" : "Assigned Tickets"} (
              {deptTickets.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("sms")}
              className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                subTab === "sms"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-white"
              }`}
            >
              SMS / Offline Intake
            </button>
          </div>
          {subTab === "tickets" && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={adminSearch}
                onChange={(e) => setAdminSearch(e.target.value)}
                placeholder="Search student name, roll, email, phone, or ID..."
                className="w-full rounded-full border border-slate-200 bg-slate-50/80 px-3.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 transition-all duration-150 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10 focus:outline-none sm:w-64"
              />
              {["All", ...STATUS_OPTIONS].map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    statusFilter === status
                      ? "bg-indigo-50 text-indigo-700 shadow-2xs ring-1 ring-indigo-200/80"
                      : "bg-slate-100/80 text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          )}
        </div>

        {subTab === "sms" ? (
          <SmsIntakePanel
            department={department}
            adminAuth={
              isDeptDirectlyUnlocked
                ? { deptKey: department.key, passcode: department.passcode }
                : { deptKey: "DEAN", passcode: DEPARTMENTS.DEAN.passcode }
            }
          />
        ) : sortedTickets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center text-sm text-slate-500">
            No tickets in this status.
          </div>
        ) : (
          <div className="space-y-4">
            {sortedTickets.map((ticket) => {
              const draft = remarkDrafts[ticket.id] || "";
              const deptName =
                DEPARTMENTS[ticket.category]?.name || ticket.category;
              const sla = getSlaStatus(ticket);
              const isTimelineOpen = expandedTimelineId === ticket.id;
              const rerouteTarget =
                rerouteTargets[ticket.id] || ticket.category;

              return (
                <article
                  key={ticket.id}
                  data-testid={`dept-ticket-${ticket.id}`}
                  className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_-6px_rgba(15,23,42,0.08)] transition hover:border-slate-300/80 hover:shadow-[0_6px_18px_-8px_rgba(15,23,42,0.12)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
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
                    <span className="text-xs text-slate-400">
                      {formatRelativeTime(ticket.createdAt)} · ▲ {ticket.upvotes}{" "}
                      upvotes
                    </span>
                  </div>

                  <h4 className="mt-2.5 text-sm font-semibold text-slate-900">
                    {ticket.summary}
                  </h4>
                  <p className="mt-1 text-sm text-slate-600">
                    {ticket.queryText}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span>
                      Student: {ticket.studentName}{ticket.studentEmail ? ` · ${ticket.studentEmail}` : ""}{(deptPhones[ticket.id] || ticket.studentPhone) ? <> · <a href={`tel:${(deptPhones[ticket.id] || ticket.studentPhone).replace(/[^+\d]/g, "")}`} className="font-semibold text-indigo-600 hover:underline">📞 {deptPhones[ticket.id] || ticket.studentPhone}</a></> : ""}
                      {ticket.source
                        ? ` · Classification: ${ticket.source}`
                        : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTimelineId(isTimelineOpen ? null : ticket.id)
                      }
                      className="cursor-pointer font-medium text-indigo-600 hover:underline"
                    >
                      {isTimelineOpen ? "Hide timeline" : "View timeline"}
                    </button>
                  </div>

                  {ticket.attachment && (
                    <TicketAttachmentImage
                      attachment={ticket.attachment}
                      className="max-h-40 rounded-lg border border-slate-200 object-cover"
                    />
                  )}

                  {ticket.remark && (
                    <div className="mt-3 rounded-lg border border-slate-200/70 bg-slate-50/80 p-3 text-xs text-slate-700">
                      <p className="font-semibold text-slate-900">
                        Existing Remarks:
                      </p>
                      <p className="mt-1 whitespace-pre-line">{ticket.remark}</p>
                    </div>
                  )}

                  {isTimelineOpen && (
                    <div className="mt-3 rounded-lg border border-slate-200/70 bg-slate-50/70 p-2.5 text-[11px] text-slate-600">
                      <p className="font-semibold text-slate-800">Timeline</p>
                      <ul className="mt-1 space-y-1">
                        {(ticket.timeline || [
                          { action: "Ticket created", at: ticket.createdAt },
                        ]).map((ev, idx) => (
                          <li key={idx} className="flex justify-between gap-2">
                            <span>• {ev.action}</span>
                            <span className="shrink-0 text-slate-400">
                              {formatRelativeTime(ev.at)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`status-${ticket.id}`}
                          className="text-xs font-medium text-slate-600"
                        >
                          Status:
                        </label>
                        <select
                          id={`status-${ticket.id}`}
                          value={ticket.status}
                          onChange={(e) =>
                            onUpdateTicket(ticket.id, { status: e.target.value })
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition focus:border-indigo-400 focus:bg-white focus:outline-none"
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={reevaluatingId === ticket.id}
                          onClick={() => handleReevaluateSeverity(ticket)}
                          className="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {reevaluatingId === ticket.id
                            ? "Re-evaluating..."
                            : "↻ Re-evaluate Severity"}
                        </button>
                        {reevalMessage[ticket.id] && (
                          <span className="text-[11px] font-medium text-emerald-700">
                            {reevalMessage[ticket.id]}
                          </span>
                        )}
                      </div>

                      {/* Department Re-Routing */}
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor={`reroute-${ticket.id}`}
                          className="text-xs font-medium text-slate-600"
                        >
                          Re-route:
                        </label>
                        <select
                          id={`reroute-${ticket.id}`}
                          value={rerouteTarget}
                          onChange={(e) =>
                            setRerouteTargets((prev) => ({
                              ...prev,
                              [ticket.id]: e.target.value,
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1.5 text-xs font-medium text-slate-800"
                        >
                          {operationalDeptKeys.map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={rerouteTarget === ticket.category}
                          onClick={() => handleReroute(ticket)}
                          className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Transfer
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-1 items-center gap-2">
                      <input
                        type="text"
                        value={draft}
                        onChange={(e) =>
                          setRemarkDrafts((prev) => ({
                            ...prev,
                            [ticket.id]: e.target.value,
                          }))
                        }
                        placeholder="Add a short remark..."
                        aria-label={`Add remark for ${ticket.id}`}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-900 shadow-inner placeholder:text-slate-400 transition focus:border-indigo-400 focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRemark(ticket)}
                        className="shrink-0 cursor-pointer rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-600"
                      >
                        Add Remark
                      </button>
                      {savedNotice[ticket.id] && (
                        <span className="shrink-0 text-xs font-medium text-emerald-600">
                          Saved
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}