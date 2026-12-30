import { useEffect, useMemo, useState } from "react";
import { DEPARTMENTS } from "../../department.js";
import { classifyQuery } from "../../classifier.js";
import { getUserProfile, uploadTicketAttachment } from "../firebase.js";
import { findSimilarTickets } from "../utils/duplicateCheck.js";
import { getSlaStatus } from "../utils/sla.js";
import { detectEmergencyType } from "../utils/emergencyHelplines.js";
import { EmergencyAlertPopup } from "./EmergencyAlertPopup.jsx";
import TicketAttachmentImage from "./TicketAttachmentImage.jsx";
import { buildSmsHref, formatOfflineSmsBody } from "../utils/smsOffline.js";
import { executeRecaptcha } from "../utils/recaptcha.js";
import {
  SEVERITY_STYLES,
  STATUS_STYLES,
  formatRelativeTime,
} from "../utils/ticketStyles.js";

const STATUS_FILTERS = ["All", "Open", "In Progress", "Resolved", "My Queries"];

export default function StudentPortal({
  authUser,
  userProfile,
  tickets,
  userVotes = {},
  myTicketIds = [],
  onAddTicket,
  onUpvoteTicket,
  onDeleteTicket,
  onRateTicket,
  onOpenEmergency,
}) {
  const [queryText, setQueryText] = useState("");
  const [attachment, setAttachment] = useState(null);
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [routedResult, setRoutedResult] = useState(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedTimelineId, setExpandedTimelineId] = useState(null);
  const [visibleCount, setVisibleCount] = useState(8);
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [deleteNotice, setDeleteNotice] = useState("");

  useEffect(() => {
    setVisibleCount(8);
  }, [searchQuery, statusFilter]);

  const liveEmergencyType = useMemo(
    () => detectEmergencyType(queryText),
    [queryText]
  );

  const similarTickets = useMemo(
    () => findSimilarTickets(queryText, tickets),
    [queryText, tickets]
  );

  function handleAttachmentChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setValidationError("Please choose an image smaller than 5 MB.");
      return;
    }
    setAttachmentFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAttachment({ name: file.name, dataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedQuery = queryText.trim();
    if (!trimmedQuery) {
      setValidationError("Please describe your query before submitting.");
      return;
    }

    setValidationError("");
    setSubmitError("");
    setIsSubmitting(true);

    try {
      const onlineNow =
        typeof navigator === "undefined" || navigator.onLine !== false;
      if (onlineNow) {
        await executeRecaptcha("SUBMIT_QUERY");
      }
      // 1. Classify query using AI / Rule Engine
      const classification = await classifyQuery(trimmedQuery);
      const matchedKey =
        classification?.category && DEPARTMENTS[classification.category]
          ? classification.category
          : null;
      const matchedDept = matchedKey ? DEPARTMENTS[matchedKey] : null;

      // 2. Auto-retrieve query raiser's profile data (instant local fallback when offline)
      const dbProfile =
        (onlineNow && authUser?.uid
          ? await getUserProfile(authUser.uid)
          : null) || userProfile;

      const formattedStudentName = dbProfile
        ? `${dbProfile.name} (${dbProfile.year} ${dbProfile.branch} · ${dbProfile.section}, Roll: ${dbProfile.rollNumber})`
        : authUser?.email || "Student";

      const nextNum =
        tickets.reduce((max, t) => {
          const match = /^TKT-(\d+)$/.exec(t.id);
          return match ? Math.max(max, Number(match[1])) : max;
        }, 100) + 1;

      const ticketId = `TKT-${nextNum}`;
      let finalAttachment = attachment || null;
      if (attachmentFile && typeof navigator !== "undefined" && navigator.onLine) {
        try {
          const uploaded = await uploadTicketAttachment(attachmentFile, ticketId);
          if (uploaded?.dataUrl) finalAttachment = uploaded;
        } catch {
          // Fallback to local dataUrl if storage upload fails
        }
      }

      const newTicket = {
        id: ticketId,
        studentUid: authUser?.uid || "",
        studentName: formattedStudentName,
        studentEmail: dbProfile?.collegeEmail || authUser?.email || "",
        studentPhone: dbProfile?.phoneNumber || "",
        studentProfile: dbProfile
          ? {
              name: dbProfile.name,
              collegeEmail: dbProfile.collegeEmail,
              branch: dbProfile.branch,
              year: dbProfile.year,
              section: dbProfile.section,
              rollNumber: dbProfile.rollNumber,
              phoneNumber: dbProfile.phoneNumber || "",
            }
          : null,
        queryText: trimmedQuery,
        summary: classification?.summary || trimmedQuery.slice(0, 55),
        category: matchedKey || classification?.category || "UNASSIGNED",
        severity: classification?.severity || "Medium",
        status: "Open",
        upvotes: 0,
        remark: "",
        attachment: finalAttachment,
        source: classification?.source || "Classifier",
        createdAt: new Date().toISOString(),
      };

      const saved = await onAddTicket(newTicket);
      const finalCategory = saved?.category || newTicket.category;
      const finalDept = DEPARTMENTS[finalCategory] || matchedDept;
      const isOffline =
        Boolean(saved?.pendingSync) ||
        (typeof navigator !== "undefined" && navigator.onLine === false);
      const smsBody = formatOfflineSmsBody({
        category: finalCategory,
        severity: saved?.severity || newTicket.severity,
        studentName: dbProfile?.name || newTicket.studentName,
        rollNumber: dbProfile?.rollNumber || "",
        phoneNumber: dbProfile?.phoneNumber || "",
        queryText: trimmedQuery,
      });
      const smsHref = finalDept?.pocPhone
        ? buildSmsHref(finalDept.pocPhone, smsBody)
        : "";

      setRoutedResult({
        ticketId: saved?.id || newTicket.id,
        severity: saved?.severity || newTicket.severity,
        summary: saved?.summary || newTicket.summary,
        source: saved?.source || newTicket.source,
        department: finalDept,
        rawCategory: finalCategory,
        studentName: newTicket.studentName,
        studentEmail: newTicket.studentEmail,
        studentPhone: dbProfile?.phoneNumber || "",
        isOffline,
        smsBody,
        smsHref,
        emergencyType: saved?.emergencyType ?? classification?.emergencyType ?? liveEmergencyType,
      });
      setQueryText("");
      setAttachment(null);
      setAttachmentFile(null);
    } catch {
      setSubmitError(
        "Unable to process your query right now. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const filteredTickets = tickets.filter((ticket) => {
    const matchesStatus =
      statusFilter === "All"
        ? true
        : statusFilter === "My Queries"
        ? myTicketIds.includes(ticket.id)
        : ticket.status === statusFilter;

    const q = searchQuery.trim().toLowerCase();
    const deptName = DEPARTMENTS[ticket.category]?.name || ticket.category || "";
    const matchesSearch =
      !q ||
      ticket.id.toLowerCase().includes(q) ||
      ticket.queryText.toLowerCase().includes(q) ||
      (ticket.summary || "").toLowerCase().includes(q) ||
      deptName.toLowerCase().includes(q) ||
      ticket.status.toLowerCase().includes(q) ||
      (ticket.severity || "").toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <section className="md:col-span-6">
          <div className="h-full rounded-2xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_10px_28px_-12px_rgba(15,23,42,0.09)] ring-1 ring-white sm:p-6">
            <div className="mb-4">
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
                New Query
              </span>
              <h2 className="mt-2 text-lg font-bold tracking-tight text-slate-900">
                Raise a Student Query
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Just describe your issue below—your profile details are
                automatically fetched from your account and linked to the
                ticket.
              </p>
            </div>

            {userProfile && (
              <div className="mb-4 break-words rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  Signed in as:
                </span>{" "}
                {userProfile.name} · {userProfile.year} {userProfile.branch} (
                {userProfile.section}) · Roll: {userProfile.rollNumber} ·{" "}
                <span className="text-indigo-600">
                  {userProfile.collegeEmail}
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="query-text"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Query Text <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="query-text"
                  rows={5}
                  required
                  value={queryText}
                  onChange={(e) => {
                    setQueryText(e.target.value);
                    if (validationError) setValidationError("");
                  }}
                  placeholder="Describe your issue (e.g. Wi-Fi outage, hall ticket error, hostel mess food, leaking water cooler)..."
                  className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 shadow-inner placeholder:text-slate-400 transition-all duration-150 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10 focus:outline-none"
                />
              </div>

              {liveEmergencyType && (
                <EmergencyAlertPopup
                  emergencyType={liveEmergencyType}
                  userPhone={userProfile?.phoneNumber}
                  onOpenAll={onOpenEmergency}
                />
              )}

              {similarTickets.length > 0 && (
                <div
                  data-testid="duplicate-suggestion"
                  className="rounded-xl border border-amber-200/80 bg-amber-50/75 p-3 text-xs text-amber-900"
                >
                  <p className="font-semibold">
                    Similar active issue already reported — upvote instead?
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {similarTickets.map((sim) => (
                      <div
                        key={sim.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/90 px-2.5 py-1.5 ring-1 ring-amber-200/60"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-slate-600">
                            {sim.id}
                          </span>{" "}
                          <span className="truncate text-slate-800">
                            {sim.summary}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUpvoteTicket(sim.id)}
                          className="shrink-0 cursor-pointer rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          {userVotes[sim.id]
                            ? `✓ Upvoted (${sim.upvotes})`
                            : `▲ Upvote (${sim.upvotes})`}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="query-attachment"
                  className="mb-1.5 block text-xs font-medium text-slate-600"
                >
                  Attach Photo Evidence (optional, max 5 MB · Supabase Storage)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    id="query-attachment"
                    type="file"
                    accept="image/*"
                    onChange={handleAttachmentChange}
                    className="block w-full text-xs text-slate-500 file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100"
                  />
                  {attachment && (
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                      <img
                        src={attachment.dataUrl}
                        alt={attachment.name}
                        className="h-8 w-8 rounded object-cover"
                      />
                      <span className="max-w-[140px] truncate text-slate-700">
                        {attachment.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => { setAttachment(null); setAttachmentFile(null); }}
                        className="cursor-pointer font-semibold text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {validationError && (
                <p
                  role="alert"
                  className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-xs font-medium text-amber-800"
                >
                  {validationError}
                </p>
              )}

              {submitError && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-200/80 bg-rose-50/80 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  {submitError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full cursor-pointer rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20 transition hover:bg-indigo-600 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting
                  ? "Classifying & Linking Profile..."
                  : "Submit Query"}
              </button>
            </form>
          </div>
        </section>

        <section className="md:col-span-6">
          {routedResult ? (
            <div
              role="status"
              data-testid="routed-poc-card"
              className="h-full rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-sky-50/75 via-white to-emerald-50/70 p-6 shadow-[0_10px_30px_-10px_rgba(79,70,229,0.14)] ring-1 ring-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/70 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 shadow-2xs">
                  <span>✓</span>
                  <span>Routed &amp; Point-of-Contact</span>
                </span>
                <span className="rounded-lg bg-white/80 px-2.5 py-1 font-mono text-xs font-semibold text-slate-500 ring-1 ring-slate-200/70">
                  {routedResult.ticketId}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Matched Department
                  </p>
                  <h3 className="mt-0.5 text-xl font-bold text-slate-900">
                    {routedResult.department?.name ||
                      `${routedResult.rawCategory} (Unavailable)`}
                  </h3>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-semibold shadow-2xs ${
                    SEVERITY_STYLES[routedResult.severity] ||
                    SEVERITY_STYLES.Medium
                  }`}
                >
                  {routedResult.severity} Severity
                </span>
              </div>

              <p className="mt-2.5 rounded-xl bg-white/70 px-3.5 py-2 text-sm text-slate-600 ring-1 ring-slate-200/60">
                <span className="font-medium text-slate-800">Summary:</span>{" "}
                {routedResult.summary}
              </p>

              <p className="mt-2 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  Auto-Linked Student:
                </span>{" "}
                {routedResult.studentName} ({routedResult.studentEmail})
              </p>

              {routedResult.isOffline && routedResult.smsHref && (
                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950 shadow-2xs">
                  <p className="font-bold text-amber-900">
                    Offline Mode: Send via Cellular SMS (No Internet Needed)
                  </p>
                  <p className="mt-1 text-amber-800">
                    Your query was classified offline for{" "}
                    <span className="font-semibold">
                      {routedResult.department?.name}
                    </span>
                    . Tap below to send it via SMS from{" "}
                    <span className="font-semibold">
                      {routedResult.studentPhone || "your registered number"}
                    </span>{" "}
                    to{" "}
                    <span className="font-semibold">
                      {routedResult.department?.pocPhone}
                    </span>
                    .
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <a
                      href={routedResult.smsHref}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-amber-700"
                    >
                      Send SMS to {routedResult.department?.key || "Department"}
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        navigator.clipboard?.writeText(routedResult.smsBody)
                      }
                      className="inline-flex items-center rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Copy SMS Text
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200/70 bg-white/90 p-3.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]">
                  <p className="text-xs font-medium text-slate-400">
                    Officer Name
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    {routedResult.department?.pocName || "Unavailable"}
                  </p>
                  {routedResult.department?.pocRole && (
                    <p className="text-xs text-slate-500">
                      {routedResult.department.pocRole}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200/70 bg-white/90 p-3.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]">
                  <p className="text-xs font-medium text-slate-400">
                    Office Room
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    {routedResult.department?.office || "Unavailable"}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/70 bg-white/90 p-3.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]">
                  <p className="text-xs font-medium text-slate-400">Email</p>
                  <p className="mt-0.5 break-all text-sm font-semibold text-indigo-600">
                    {routedResult.department?.email || "Unavailable"}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/70 bg-white/90 p-3.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]">
                  <p className="text-xs font-medium text-slate-400">
                    SLA Hours
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    {routedResult.department?.slaHours != null
                      ? `${routedResult.department.slaHours} hours`
                      : "Unavailable"}
                  </p>
                </div>
              </div>

              {routedResult.emergencyType && (
                <div className="mt-4">
                  <EmergencyAlertPopup
                    emergencyType={routedResult.emergencyType}
                    userPhone={userProfile?.phoneNumber}
                    onOpenAll={onOpenEmergency}
                  />
                </div>
              )}

              <p className="mt-4 text-xs text-slate-500">
                Classified via{" "}
                <span className="font-medium text-slate-700">
                  {routedResult.source}
                </span>
              </p>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300/80 bg-gradient-to-br from-white/80 via-slate-50/70 to-indigo-50/40 p-8 text-center shadow-[0_6px_24px_-12px_rgba(15,23,42,0.06)]">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-sky-50 text-2xl shadow-sm ring-1 ring-indigo-100/80">
                &#129517;
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                Routed &amp; Point-of-Contact Card
              </h3>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                Submit a query on the left to see the matched department,
                assigned officer details, severity level, and SLA response time.
              </p>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)] ring-1 ring-white">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              All Campus Tickets ({filteredTickets.length})
            </h2>
            <p className="text-sm text-slate-500">
              Search existing tickets, track SLA status, or upvote issues
              affecting you.
            </p>
          </div>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by ID, query, severity, or department..."
            aria-label="Search tickets"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 shadow-inner placeholder:text-slate-400 transition-all duration-150 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10 focus:outline-none sm:w-80"
          />
        </div>

        <div className="mb-5 flex flex-wrap gap-2">
          {STATUS_FILTERS.map((status) => (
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
              {status === "My Queries" && ` (${myTicketIds.length})`}
            </button>
          ))}
        </div>

        {deleteNotice && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            {deleteNotice}
          </div>
        )}

        {filteredTickets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center text-sm text-slate-500">
            No tickets match your search or filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredTickets.slice(0, visibleCount).map((ticket) => {
              const dept = DEPARTMENTS[ticket.category];
              const sla = getSlaStatus(ticket);
              const isTimelineOpen = expandedTimelineId === ticket.id;

              return (
                <article
                  key={ticket.id}
                  className={`cv-card flex flex-col justify-between rounded-xl border bg-white p-4 shadow-xs transition-colors duration-150 hover:border-slate-300 sm:p-5 ${
                    ticket.severity === "Critical"
                      ? "border-slate-200 border-l-4 border-l-rose-500"
                      : "border-slate-200"
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
                          {ticket.id}
                        </span>
                        <span className="rounded-md border border-indigo-100 bg-indigo-50/80 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          {dept?.name || ticket.category || "Unavailable"}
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
                        {ticket.pendingSync && (
                          <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            ⏳ Queued Offline
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-400">
                        {formatRelativeTime(ticket.createdAt)}
                      </span>
                    </div>

                    <h3 className="mt-2.5 text-sm font-semibold text-slate-900">
                      {ticket.summary}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {ticket.queryText}
                    </p>

                    {ticket.attachment && (
                      <TicketAttachmentImage
                        attachment={ticket.attachment}
                        className="max-h-36 rounded-lg border border-slate-200 object-cover"
                      />
                    )}

                    {ticket.remark && (
                      <div className="mt-3 rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-xs text-slate-700">
                        <span className="font-semibold text-slate-900">
                          Department Remark:
                        </span>{" "}
                        <span className="whitespace-pre-line">{ticket.remark}</span>
                      </div>
                    )}

                    {ticket.status === "Resolved" && onRateTicket && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200/60 bg-emerald-50/60 px-3 py-2 text-xs">
                        <span className="font-medium text-emerald-900">
                          {ticket.rating
                            ? `Your Rating: ${ticket.rating}/5 ★`
                            : "Rate this resolution:"}
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => onRateTicket(ticket.id, star)}
                              aria-label={`Rate ${ticket.id} ${star} stars`}
                              className={`cursor-pointer text-sm transition ${
                                (ticket.rating || 0) >= star
                                  ? "text-amber-500"
                                  : "text-slate-300 hover:text-amber-400"
                              }`}
                            >
                              ★
                            </button>
                          ))}
                        </div>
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
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      <span>
                        {ticket.studentUid && authUser?.uid === ticket.studentUid
                          ? "Raised by You (Hidden from peers)"
                          : "Campus Student (Anonymous)"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTimelineId(
                            isTimelineOpen ? null : ticket.id
                          )
                        }
                        className="cursor-pointer text-[11px] font-medium text-indigo-600 hover:underline"
                      >
                        {isTimelineOpen ? "Hide timeline" : "Timeline"}
                      </button>
                      {ticket.studentUid &&
                        authUser?.uid === ticket.studentUid &&
                        onDeleteTicket && (
                          confirmDeleteId === ticket.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === ticket.id}
                                onClick={async () => {
                                  setDeletingId(ticket.id);
                                  try {
                                    const res = await onDeleteTicket(ticket.id);
                                    const deptLabel =
                                      res?.deptName ||
                                      dept?.name ||
                                      ticket.category;
                                    const deptEmail =
                                      res?.deptEmail || dept?.email || "";
                                    setDeleteNotice(
                                      `Query ${ticket.id} deleted. Message sent to ${deptLabel}${
                                        deptEmail ? ` (${deptEmail})` : ""
                                      }.`
                                    );
                                  } catch {
                                    setDeleteNotice(
                                      `Unable to delete ${ticket.id}. Please try again.`
                                    );
                                  } finally {
                                    setDeletingId("");
                                    setConfirmDeleteId("");
                                  }
                                }}
                                className="cursor-pointer rounded bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                              >
                                {deletingId === ticket.id
                                  ? "Deleting..."
                                  : "Confirm Delete"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId("")}
                                className="cursor-pointer text-[11px] font-medium text-slate-500 hover:underline"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              data-testid={`delete-ticket-${ticket.id}`}
                              onClick={() => setConfirmDeleteId(ticket.id)}
                              className="cursor-pointer text-[11px] font-semibold text-rose-600 hover:underline"
                            >
                              Delete
                            </button>
                          )
                        )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpvoteTicket(ticket.id)}
                      aria-label={`Upvote ${ticket.id}`}
                      aria-pressed={Boolean(userVotes[ticket.id])}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold shadow-2xs transition ${
                        userVotes[ticket.id]
                          ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                          : "border-slate-200/80 bg-slate-50/70 text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/80 hover:text-indigo-700"
                      }`}
                    >
                      <span>{userVotes[ticket.id] ? "✓ Upvoted" : "▲ +1"}</span>
                      <span className="rounded bg-white px-1.5 py-0.5 text-slate-800 ring-1 ring-slate-200/70">
                        {ticket.upvotes}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {filteredTickets.length > visibleCount && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + 8)}
              className="cursor-pointer rounded-xl border border-slate-200/80 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all duration-150 hover:border-indigo-300 hover:bg-indigo-50/70 hover:text-indigo-700 active:scale-[0.98]"
            >
              Show More Tickets ({filteredTickets.length - visibleCount} remaining)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}