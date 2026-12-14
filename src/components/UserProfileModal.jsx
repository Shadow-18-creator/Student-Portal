import { useEffect, useState } from "react";
import { DEPARTMENTS } from "../../department.js";
import { saveUserProfile } from "../firebase.js";
import {
  SEVERITY_STYLES,
  STATUS_STYLES,
  formatRelativeTime,
} from "../utils/ticketStyles.js";

export default function UserProfileModal({
  isOpen,
  authUser,
  userProfile,
  tickets,
  onProfileUpdated,
  onClose,
}) {
  const [phoneInput, setPhoneInput] = useState(userProfile?.phoneNumber || "");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (isOpen) {
      setPhoneInput(userProfile?.phoneNumber || "");
      setStatusMsg("");
      setErrorMsg("");
    }
  }, [isOpen, userProfile?.phoneNumber]);

  if (!isOpen || !userProfile) return null;

  const myTickets = tickets.filter((t) => t.studentUid === authUser?.uid);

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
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
            <p className="text-xs text-slate-500">
              {userProfile.year} {userProfile.branch} · {userProfile.section} ·
              Roll: {userProfile.rollNumber} · {userProfile.collegeEmail}
            </p>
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

        {/* Update Phone Number */}
        <form
          onSubmit={handleSavePhone}
          className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4"
        >
          <label
            htmlFor="profile-modal-phone"
            className="block text-xs font-semibold text-slate-800"
          >
            Phone Number (Private — used for admin contact &amp; emergency
            helpline routing)
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              id="profile-modal-phone"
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
            <p
              role="status"
              className="mt-2 text-xs font-medium text-emerald-700"
            >
              ✓ {statusMsg}
            </p>
          )}
        </form>

        {/* Past Raised Tickets */}
        <div className="mt-6">
          <h3 className="text-sm font-bold text-slate-900">
            My Past Raised Tickets ({myTickets.length})
          </h3>
          <p className="text-xs text-slate-500">
            History of all queries you have submitted.
          </p>

          {myTickets.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
              You have not raised any tickets yet.
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {myTickets.map((ticket) => (
                <article
                  key={ticket.id}
                  className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                >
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
                          SEVERITY_STYLES[ticket.severity] ||
                          SEVERITY_STYLES.Medium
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
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatRelativeTime(ticket.createdAt)} · ▲ {ticket.upvotes}
                    </span>
                  </div>

                  <h4 className="mt-2 text-sm font-semibold text-slate-900">
                    {ticket.summary}
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {ticket.queryText}
                  </p>

                  {ticket.remark && (
                    <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
                      <span className="font-semibold text-slate-900">
                        Remark:
                      </span>{" "}
                      <span className="whitespace-pre-line">
                        {ticket.remark}
                      </span>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}