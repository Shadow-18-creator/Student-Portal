import { useCallback, useEffect, useState } from "react";
import { DEPARTMENTS } from "../../department.js";
import { getFirebaseAuthHeaders } from "../firebase.js";
import { apiUrl } from "../utils/apiBase.js";
import { formatRelativeTime } from "../utils/ticketStyles.js";

const CACHE_KEY = "student_portal_announcements_cache";

function readCachedAnnouncements() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function AnnouncementPanel({
  isDeanUnlocked = false,
  deanName = "",
  onOpenDean,
}) {
  const [announcements, setAnnouncements] = useState(readCachedAnnouncements);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState("General");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");

  const fetchAnnouncements = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setLoading(false);
      return;
    }
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(apiUrl("/api/announcements"), { method: "GET", headers });
      const json = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(json.announcements)) {
        setAnnouncements(json.announcements);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(json.announcements));
        } catch {
          // Ignore storage errors
        }
      }
    } catch {
      // Keep cached announcements if offline/transiently unreachable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  async function handlePost(e) {
    e.preventDefault();
    if (!isDeanUnlocked || submitting) return;
    if (!title.trim() || !message.trim()) return;

    setSubmitting(true);
    setError("");
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(apiUrl("/api/announcements"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          priority,
          postedBy: deanName || DEPARTMENTS.DEAN?.pocName || "Dean Office",
          adminAuth: {
            deptKey: "DEAN",
            passcode: DEPARTMENTS.DEAN?.passcode,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to post announcement");
      }
      if (json.announcement) {
        setAnnouncements((prev) => {
          const next = [json.announcement, ...prev];
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      }
      setTitle("");
      setMessage("");
      setPriority("General");
    } catch (err) {
      setError(err.message || "Unable to post announcement");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id) {
    if (!isDeanUnlocked || deletingId) return;
    setDeletingId(id);
    setError("");
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(apiUrl("/api/announcements"), {
        method: "DELETE",
        headers,
        body: JSON.stringify({
          id,
          adminAuth: {
            deptKey: "DEAN",
            passcode: DEPARTMENTS.DEAN?.passcode,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to delete announcement");
      }
      setAnnouncements((prev) => {
        const next = prev.filter((a) => a.id !== id);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
    } catch (err) {
      setError(err.message || "Unable to delete announcement");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <section
      aria-label="Dean Announcements"
      data-testid="announcement-panel"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700">
            📢 Campus Noticeboard
          </span>
          <h2 className="mt-1 text-base font-bold tracking-tight text-slate-900">
            Dean Announcements
          </h2>
        </div>
        <button
          type="button"
          onClick={fetchAnnouncements}
          title="Refresh announcements"
          className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
        >
          ↻
        </button>
      </div>

      {/* Dean-only Post Form */}
      {isDeanUnlocked ? (
        <form
          onSubmit={handlePost}
          className="mt-3 space-y-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3"
        >
          <p className="text-[11px] font-bold text-indigo-900">
            Post Official Announcement (Dean)
          </p>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement title..."
            maxLength={140}
            required
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-400 focus:outline-none"
          />
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write campus notice for all students..."
            maxLength={2000}
            required
            className="w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-400 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              aria-label="Announcement priority"
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="General">General</option>
              <option value="Urgent">Urgent</option>
            </select>
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "Posting..." : "Publish"}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-500">
          <span>Read-only for students</span>
          {onOpenDean && (
            <button
              type="button"
              onClick={onOpenDean}
              className="cursor-pointer font-semibold text-indigo-600 hover:underline"
            >
              Dean Login →
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
          {error}
        </p>
      )}

      {/* Announcements Feed */}
      <div className="mt-3 space-y-2.5">
        {loading && announcements.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Loading announcements...
          </p>
        ) : announcements.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-6 text-center text-xs text-slate-500">
            No announcements from the Dean Office yet.
          </div>
        ) : (
          announcements.map((item) => (
            <article
              key={item.id}
              className={`cv-card rounded-xl border p-3 text-xs ${
                item.priority === "Urgent"
                  ? "border-rose-200 border-l-4 border-l-rose-500 bg-rose-50/50"
                  : "border-slate-200 bg-slate-50/70"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      item.priority === "Urgent"
                        ? "bg-rose-600 text-white"
                        : "bg-indigo-100 text-indigo-800"
                    }`}
                  >
                    {item.priority}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {formatRelativeTime(item.created_at)}
                  </span>
                </div>
                {isDeanUnlocked && (
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item.id)}
                    className="cursor-pointer text-[11px] font-semibold text-rose-600 hover:underline disabled:opacity-50"
                  >
                    {deletingId === item.id ? "..." : "Delete"}
                  </button>
                )}
              </div>
              <h3 className="mt-1.5 text-xs font-bold text-slate-900">
                {item.title}
              </h3>
              <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-600">
                {item.message}
              </p>
              <p className="mt-1.5 text-[10px] font-medium text-slate-400">
                — {item.posted_by || "Dean Office"}
              </p>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
