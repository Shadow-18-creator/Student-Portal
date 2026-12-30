import { useCallback, useEffect, useState } from "react";
import { getFirebaseAuthHeaders } from "../firebase.js";
import { apiUrl } from "../utils/apiBase.js";
import { SEVERITY_STYLES, formatRelativeTime } from "../utils/ticketStyles.js";

export default function SmsIntakePanel({ department, adminAuth }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMsg, setActionMsg] = useState("");

  const [senderPhone, setSenderPhone] = useState("");
  const [rawSms, setRawSms] = useState("");
  const [submittingManual, setSubmittingManual] = useState(false);

  // Admin-only Query Raiser (from Twilio SMS or manual phone + query)
  const [raiserPhone, setRaiserPhone] = useState("");
  const [raiserQuery, setRaiserQuery] = useState("");
  const [raiserSmsId, setRaiserSmsId] = useState("");
  const [raisingFromPhone, setRaisingFromPhone] = useState(false);
  const [raiserUnverifiedPrompt, setRaiserUnverifiedPrompt] = useState(false);
  const [raisedResult, setRaisedResult] = useState(null);

  const [busyId, setBusyId] = useState("");
  const [unverifiedPromptId, setUnverifiedPromptId] = useState("");

  const fetchInbox = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(
        apiUrl(`/api/sms-intake?deptKey=${encodeURIComponent(adminAuth.deptKey)}`),
        {
          method: "GET",
          headers: {
            ...headers,
            "x-dept-key": adminAuth.deptKey,
            "x-dept-passcode": adminAuth.passcode,
          },
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Unable to load SMS intake inbox");
      }
      setItems(Array.isArray(json.items) ? json.items : []);
    } catch (err) {
      setError(err.message || "Unable to load SMS intake inbox");
    } finally {
      setLoading(false);
    }
  }, [adminAuth.deptKey, adminAuth.passcode]);

  useEffect(() => {
    fetchInbox();
  }, [fetchInbox]);

  async function handleLogManual(e) {
    e.preventDefault();
    if (!senderPhone.trim() || !rawSms.trim()) return;
    setSubmittingManual(true);
    setError("");
    setActionMsg("");
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(apiUrl("/api/sms-intake"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "log_manual",
          adminAuth,
          senderPhone: senderPhone.trim(),
          rawSms: rawSms.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to log received SMS");
      }
      setSenderPhone("");
      setRawSms("");
      setActionMsg(
        json.matchedProfile
          ? `SMS logged & matched to student ${json.matchedProfile.name} (${json.matchedProfile.college_email}).`
          : "SMS logged. Sender phone did not match a registered student profile yet."
      );
      await fetchInbox();
    } catch (err) {
      setError(err.message || "Failed to log SMS");
    } finally {
      setSubmittingManual(false);
    }
  }

  async function handlePromote(smsId, allowUnverified = false) {
    setBusyId(smsId);
    setError("");
    setActionMsg("");
    setUnverifiedPromptId("");
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(apiUrl("/api/sms-intake"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "promote",
          adminAuth,
          smsId,
          allowUnverified,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.code === "UNVERIFIED_PHONE") {
          setUnverifiedPromptId(smsId);
        }
        throw new Error(json.error || "Failed to promote SMS to ticket");
      }
      setActionMsg(
        `Ticket ${json.ticketId} created via ${json.source} (${json.category} · ${json.severity}, SLA: ${json.slaHours}h)${
          json.matchedProfile
            ? ` for verified student ${json.matchedProfile.name}`
            : ""
        }.`
      );
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("supabase-refresh-tickets"));
      }
      await fetchInbox();
    } catch (err) {
      setError(err.message || "Failed to promote SMS");
    } finally {
      setBusyId("");
    }
  }

  async function handleRaiseFromPhone(e, allowUnverified = false) {
    if (e) e.preventDefault();
    if (!raiserPhone.trim() || !raiserQuery.trim()) return;
    setRaisingFromPhone(true);
    setError("");
    setActionMsg("");
    setRaiserUnverifiedPrompt(false);
    setRaisedResult(null);
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(apiUrl("/api/sms-intake"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "raise_from_phone",
          adminAuth,
          senderPhone: raiserPhone.trim(),
          queryText: raiserQuery.trim(),
          smsId: raiserSmsId || undefined,
          allowUnverified,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.code === "UNVERIFIED_PHONE") {
          setRaiserUnverifiedPrompt(true);
        }
        throw new Error(json.error || "Failed to raise ticket from phone");
      }
      setRaisedResult(json);
      setActionMsg(
        `Ticket ${json.ticketId} raised via ${json.source} (${json.category} · ${json.severity}, SLA: ${json.slaHours}h).`
      );
      setRaiserPhone("");
      setRaiserQuery("");
      setRaiserSmsId("");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("supabase-refresh-tickets"));
      }
      await fetchInbox();
    } catch (err) {
      setError(err.message || "Failed to raise ticket from phone");
    } finally {
      setRaisingFromPhone(false);
    }
  }

  function handleLoadIntoRaiser(item) {
    setRaiserPhone(item.sender_phone || "");
    setRaiserQuery(item.query_text || item.raw_sms || "");
    setRaiserSmsId(item.id || "");
    setRaiserUnverifiedPrompt(false);
    setError("");
  }

  async function handleDismiss(smsId) {
    setBusyId(smsId);
    setError("");
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(apiUrl("/api/sms-intake"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "dismiss",
          adminAuth,
          smsId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to dismiss SMS");
      await fetchInbox();
    } catch (err) {
      setError(err.message || "Failed to dismiss SMS");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/70 p-4 text-xs text-indigo-950">
        <p className="font-bold text-indigo-900">
          Department SMS Intake Number: {department.pocPhone || "Not configured"}
        </p>
        <p className="mt-1 text-indigo-800">
          Offline student SMS messages sent to this number appear here. When you
          promote an SMS, the backend verifies the sender&apos;s phone number
          against registered student profiles, retrieves their campus details,
          and runs online Gemini AI triage to raise the official ticket.
        </p>
      </div>

      {/* Admin-Only Query Raiser (Phone Verification + Online AI Classification) */}
      <form
        onSubmit={(e) => handleRaiseFromPhone(e, false)}
        className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-emerald-950">
              Admin Query Raiser (Verify Student Phone &amp; Run AI)
            </h4>
            <p className="text-[11px] text-emerald-800">
              Enter or load a student&apos;s phone number and SMS query context.
              The system verifies the phone against the student database,
              retrieves their full profile, and runs AI triage.
            </p>
          </div>
          {raiserSmsId && (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
              Linked to {raiserSmsId.slice(0, 12)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Student Phone Number
            </label>
            <input
              type="tel"
              value={raiserPhone}
              onChange={(e) => setRaiserPhone(e.target.value)}
              placeholder="+91 9876543210"
              required
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">
              Query Context (from SMS)
            </label>
            <textarea
              rows={2}
              value={raiserQuery}
              onChange={(e) => setRaiserQuery(e.target.value)}
              placeholder="Paste or load SMS query text here..."
              required
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={raisingFromPhone}
            className="cursor-pointer rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {raisingFromPhone
              ? "Verifying Student & Running AI..."
              : "Verify Phone, Run AI & Raise Ticket"}
          </button>
          {raiserUnverifiedPrompt && (
            <button
              type="button"
              disabled={raisingFromPhone}
              onClick={() => handleRaiseFromPhone(null, true)}
              className="cursor-pointer rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Raise Anyway (Unverified Number)
            </button>
          )}
        </div>

        {raisedResult?.matchedProfile && (
          <div className="rounded-lg border border-emerald-200 bg-white p-3 text-xs text-slate-800">
            <p className="font-bold text-emerald-900">
              Verified Student Retrieved &amp; Ticket Posted ({raisedResult.ticketId})
            </p>
            <p className="mt-1">
              <span className="font-semibold">Student:</span>{" "}
              {raisedResult.matchedProfile.name} (
              {raisedResult.matchedProfile.collegeEmail})
            </p>
            <p className="mt-0.5">
              <span className="font-semibold">Academic Info:</span>{" "}
              {raisedResult.matchedProfile.year}{" "}
              {raisedResult.matchedProfile.branch} · Sec{" "}
              {raisedResult.matchedProfile.section} · Roll:{" "}
              {raisedResult.matchedProfile.rollNumber}
            </p>
            <p className="mt-0.5">
              <span className="font-semibold">AI Assignment:</span>{" "}
              {raisedResult.category} · {raisedResult.severity} · SLA{" "}
              {raisedResult.slaHours}h
            </p>
          </div>
        )}
      </form>

      {/* Manual SMS Paste / Intake Form */}
      <form
        onSubmit={handleLogManual}
        className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900">
            Paste / Log Received Offline SMS
          </h4>
          <button
            type="button"
            onClick={fetchInbox}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Refresh Inbox
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Sender Phone Number
            </label>
            <input
              type="tel"
              value={senderPhone}
              onChange={(e) => setSenderPhone(e.target.value)}
              placeholder="+91 9876543210"
              required
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">
              Received SMS Content
            </label>
            <input
              type="text"
              value={rawSms}
              onChange={(e) => setRawSms(e.target.value)}
              placeholder="[SP-SMS|HOSTEL|Critical] Name:Aarav | Dead mouse found in mess food"
              required
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submittingManual}
          className="cursor-pointer rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
        >
          {submittingManual ? "Logging SMS..." : "Add to SMS Intake"}
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}
      {actionMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
          {actionMsg}
        </div>
      )}

      {/* SMS Inbox List */}
      {loading ? (
        <p className="py-6 text-center text-xs text-slate-500">
          Loading SMS intake inbox...
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center text-xs text-slate-500">
          No offline SMS messages received for {department.name} yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    From: {item.sender_phone}
                  </span>
                  {item.matched_student_name ? (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Verified: {item.matched_student_name} (
                      {item.matched_student_email})
                    </span>
                  ) : (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      Unverified Phone (will check on promote)
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      SEVERITY_STYLES[item.offline_severity] ||
                      SEVERITY_STYLES.Medium
                    }`}
                  >
                    Offline: {item.offline_severity}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {formatRelativeTime(item.received_at)}
                </span>
              </div>

              <p className="mt-2 text-sm font-medium text-slate-900">
                {item.query_text}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                Raw SMS: {item.raw_sms}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {item.status === "Promoted" ? (
                  <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                    Promoted to {item.promoted_ticket_id}
                  </span>
                ) : item.status === "Dismissed" ? (
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">
                    Dismissed
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleLoadIntoRaiser(item)}
                      className="cursor-pointer rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                    >
                      Load into Query Raiser
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigator.clipboard?.writeText(item.query_text || item.raw_sms)
                      }
                      className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Copy SMS
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handlePromote(item.id, false)}
                      className="cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {busyId === item.id
                        ? "Verifying & Running AI..."
                        : "Quick Promote with AI"}
                    </button>
                    {unverifiedPromptId === item.id && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handlePromote(item.id, true)}
                        className="cursor-pointer rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        Raise Anyway (Unverified Number)
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleDismiss(item.id)}
                      className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Dismiss
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
