import { useEffect, useState } from "react";
import { DEPARTMENTS } from "../../department.js";
import { saveUserProfile } from "../firebase.js";
import { getSlaStatus } from "../utils/sla.js";
import {
  SEVERITY_STYLES,
  STATUS_STYLES,
  formatRelativeTime,
} from "../utils/ticketStyles.js";

function TicketCard({ ticket }) {
  const sla = getSlaStatus(ticket);
  return (
    <article className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
            {ticket.id}
          </span>
          <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
            {DEPARTMENTS[ticket.category]?.name || ticket.category}
          </span>
          <span
            className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
              SEVERITY_STYLES[ticket.severity] || SEVERITY_STYLES.Medium
            }`}
          >
            {ticket.severity}
          </span>
          <span
            className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
              STATUS_STYLES[ticket.status] || STATUS_STYLES.Open
            }`}
          >
            {ticket.status}
          </span>
          {!sla.isResolved && (
            <span
              className={`rounded border px-2 py-0.5 text-[11px] ${sla.badgeClass}`}
            >
              ⏱ {sla.label}
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-400">
          {formatRelativeTime(ticket.createdAt)} · ▲ {ticket.upvotes ?? 0}
        </span>
      </div>

      <h4 className="mt-2 text-sm font-semibold text-slate-900">
        {ticket.summary}
      </h4>
      <p className="mt-0.5 text-xs text-slate-600">{ticket.queryText}</p>

      {ticket.remark && (
        <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
          <span className="font-semibold text-slate-900">Remark:</span>{" "}
          <span className="whitespace-pre-line">{ticket.remark}</span>
        </div>
      )}
    </article>
  );
}

function ProfileContent({ authUser, userProfile, tickets, onProfileUpdated }) {
  const [phoneInput, setPhoneInput] = useState(userProfile?.phoneNumber || "");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    setPhoneInput(userProfile?.phoneNumber || "");
    setStatusMsg("");
    setErrorMsg("");
  }, [userProfile?.phoneNumber]);

  const myTickets = tickets.filter(
    (t) =>
      (authUser?.uid && t.studentUid === authUser.uid) ||
      (userProfile?.collegeEmail &&
        t.studentEmail &&
        t.studentEmail.toLowerCase() === userProfile.collegeEmail.toLowerCase())
  );
  const ongoingTickets = myTickets.filter((t) => t.status !== "Resolved");
  const pastTickets = myTickets.filter((t) => t.status === "Resolved");

  async function handleSavePhone(e) {
    e.preventDefault();
    const trimmed = phoneInput.trim();
    if (!trimmed) {
      setErrorMsg("Please enter a valid phone number.");
      return;
    }
    setErrorMsg("");
    setStatusMsg("");
    setSaving(true);
    try {
      const updated = await saveUserProfile(authUser.uid, {
        ...userProfile,
        phoneNumber: trimmed,
      });
      onProfileUpdated(updated);
      setStatusMsg("Phone number updated and saved.");
    } catch (err) {
      setErrorMsg(err?.message || "Failed to update phone number.");
    } finally {
      setSaving(false);
    }
  }

  const lockedFields = [
    { label: "Full Name", value: userProfile.name },
    { label: "College Email ID", value: userProfile.collegeEmail },
    { label: "Branch / Department", value: userProfile.branch },
    { label: "Year / Role", value: userProfile.year },
    { label: "Class & Section", value: userProfile.section },
    { label: "Roll Number / ID", value: userProfile.rollNumber },
  ];

  return (
    <div className="space-y-6">
      {/* Locked-in Campus Details */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Verified Campus Details (Locked)
          </h3>
          <span className="text-[11px] font-medium text-slate-400">
            🔒 Read-only
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {lockedFields.map((f) => (
            <div
              key={f.label}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5"
            >
              <p className="text-[11px] font-medium text-slate-400">
                🔒 {f.label}
              </p>
              <p className="mt-0.5 truncate text-sm font-semibold text-slate-800">
                {f.value || "—"}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Editable Phone Number */}
      <form
        onSubmit={handleSavePhone}
        className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4"
      >
        <label
          htmlFor="profile-phone-edit"
          className="block text-xs font-semibold text-slate-800"
        >
          Phone Number (Editable — private to admins &amp; used for emergency
          helpline routing)
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            id="profile-phone-edit"
            type="tel"
            value={phoneInput}
            onChange={(e) => {
              setPhoneInput(e.target.value);
              if (errorMsg) setErrorMsg("");
              if (statusMsg) setStatusMsg("");
            }}
            placeholder="e.g. +91 98765 43210"
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="shrink-0 cursor-pointer rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-600 disabled:opacity-60"
          >
            {saving ? "Saving..." : "Update Phone"}
          </button>
        </div>
        {errorMsg && (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600">
            {errorMsg}
          </p>
        )}
        {statusMsg && (
          <p role="status" className="mt-2 text-xs font-medium text-emerald-700">
            ✓ {statusMsg}
          </p>
        )}
      </form>

      {/* Current Ongoing Tickets */}
      <div>
        <h3 className="text-sm font-bold text-slate-900">
          Current Ongoing Tickets ({ongoingTickets.length})
        </h3>
        <p className="text-xs text-slate-500">
          Active queries currently Open or In Progress.
        </p>
        {ongoingTickets.length === 0 ? (
          <div className="mt-2.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-500">
            No ongoing tickets right now.
          </div>
        ) : (
          <div className="mt-2.5 space-y-3">
            {ongoingTickets.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} />
            ))}
          </div>
        )}
      </div>

      {/* Past Resolved Tickets */}
      <div>
        <h3 className="text-sm font-bold text-slate-900">
          Past Resolved Tickets ({pastTickets.length})
        </h3>
        <p className="text-xs text-slate-500">
          Completed queries and department resolutions.
        </p>
        {pastTickets.length === 0 ? (
          <div className="mt-2.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-500">
            No resolved tickets yet.
          </div>
        ) : (
          <div className="mt-2.5 space-y-3">
            {pastTickets.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function UserProfileSection({
  authUser,
  userProfile,
  tickets,
  onProfileUpdated,
}) {
  if (!userProfile) return null;
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.09)] ring-1 ring-white">
      <div className="mb-5 border-b border-slate-100 pb-4">
        <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
          My Profile
        </span>
        <h2 className="mt-2 text-xl font-bold text-slate-900">
          {userProfile.name}
        </h2>
        <p className="text-xs text-slate-500">
          View your locked campus profile, update your phone number, and track
          ongoing &amp; past tickets.
        </p>
      </div>
      <ProfileContent
        authUser={authUser}
        userProfile={userProfile}
        tickets={tickets}
        onProfileUpdated={onProfileUpdated}
      />
    </div>
  );
}

export default function UserProfileModal({
  isOpen,
  authUser,
  userProfile,
  tickets,
  onProfileUpdated,
  onClose,
}) {
  if (!isOpen || !userProfile) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
              My Profile
            </span>
            <h2
              id="user-profile-modal-title"
              className="mt-1.5 text-xl font-bold text-slate-900"
            >
              {userProfile.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="cursor-pointer rounded-lg px-2.5 py-1 text-sm font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        <ProfileContent
          authUser={authUser}
          userProfile={userProfile}
          tickets={tickets}
          onProfileUpdated={onProfileUpdated}
        />
      </div>
    </div>
  );
}