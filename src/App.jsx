import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { DEPARTMENTS } from "../department.js";
import {
  completeEmailLinkSignIn,
  createTicketInDb,
  deleteTicketInDb,
  fetchDepartmentPhones,
  getFirebaseAuthHeaders,
  runSlaEscalation,
  getUserProfile,
  signOutUser,
  subscribeAuth,
  subscribeOfflineQueue,
  subscribeTickets,
  syncOfflineQueue,
  toggleTicketVoteInDb,
  updateTicketInDb,
} from "./firebase.js";
import AuthGate from "./components/AuthGate.jsx";
import ProfileSetup from "./components/ProfileSetup.jsx";
import StudentPortal from "./components/StudentPortal.jsx";
import AnnouncementPanel from "./components/AnnouncementPanel.jsx";
import { apiUrl } from "./utils/apiBase.js";
const DepartmentSection = lazy(() => import("./components/DepartmentSection.jsx"));
const LeaderboardSection = lazy(() => import("./components/LeaderboardSection.jsx"));
const AnalyticsSection = lazy(() => import("./components/AnalyticsSection.jsx"));
const EmergencyModal = lazy(() => import("./components/EmergencyModal.jsx"));
const EmergencyDirectorySection = lazy(() =>
  import("./components/EmergencyModal.jsx").then((m) => ({
    default: m.EmergencyDirectorySection,
  }))
);
const UserProfileModal = lazy(() => import("./components/UserProfileModal.jsx"));
const UserProfileSection = lazy(() =>
  import("./components/UserProfileModal.jsx").then((m) => ({
    default: m.UserProfileSection,
  }))
);

const NOTIFS_KEY = "student_portal_notifications";

function sendBrowserNotification(title, body) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch {
    // Ignore unsupported notification environments
  }
}

function loadJson(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

export default function App() {
  const [authUser, setAuthUser] = useState(undefined); // undefined = loading, null = signed out
  const [userProfile, setUserProfile] = useState(undefined); // undefined = loading, null = needs setup
  const [tickets, setTickets] = useState([]);
  const [notifications, setNotifications] = useState(() => {
    const loaded = loadJson(NOTIFS_KEY, []);
    return Array.isArray(loaded) ? loaded : [];
  });
  const [showNotifs, setShowNotifs] = useState(false);
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [activeTab, setActiveTab] = useState("STUDENT");
  const [unlockedDepts, setUnlockedDepts] = useState({});
  const [deptPhones, setDeptPhones] = useState({});
  const [isOnline, setIsOnline] = useState(() => typeof navigator !== "undefined" ? navigator.onLine : true);
  const [offlineQueue, setOfflineQueue] = useState([]);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("student_portal_theme") === "dark"
        ? "dark"
        : "light";
    } catch {
      return "light";
    }
  });

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", theme === "dark");
    }
    try {
      localStorage.setItem("student_portal_theme", theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  // Complete Firebase Email Link sign-in if redirected from inbox
  useEffect(() => {
    completeEmailLinkSignIn().catch((err) => {
      console.error("Email link sign-in error:", err);
    });
  }, []);

  // Subscribe to Auth State
  useEffect(() => {
    return subscribeAuth(async (user) => {
      setAuthUser(user || null);
      if (!user) {
        setUserProfile(null);
        setUnlockedDepts({});
        return;
      }
      setUserProfile(undefined);
      try {
        const profile = await getUserProfile(user.uid);
        setUserProfile(profile || null);
      } catch {
        setUserProfile(null);
      }
    });
  }, []);

  // Track online/offline status & auto-sync queued offline tickets
  useEffect(() => {
    const unsubQueue = subscribeOfflineQueue(setOfflineQueue);
    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    if (navigator.onLine) {
      syncOfflineQueue();
    }
    return () => {
      unsubQueue();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Re-run offline queue sync once Firebase Auth user has hydrated
  useEffect(() => {
    if (isOnline && authUser?.uid && offlineQueue.length > 0) {
      syncOfflineQueue();
    }
  }, [isOnline, authUser?.uid, offlineQueue.length]);

  // Subscribe to Tickets (re-subscribes once Firebase Auth hydrates so /api/tickets returns full admin fields)
  useEffect(() => {
    return subscribeTickets((list) => {
      setTickets(Array.isArray(list) ? list : []);
    });
  }, [authUser?.uid]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTIFS_KEY, JSON.stringify(notifications));
    } catch {
      // Ignore storage errors
    }
  }, [notifications]);

  const userVotes = useMemo(() => {
    const map = {};
    if (!authUser?.uid) return map;
    for (const t of tickets) {
      if (Array.isArray(t.votedBy) && t.votedBy.includes(authUser.uid)) {
        map[t.id] = true;
      }
    }
    return map;
  }, [tickets, authUser?.uid]);

  const myTicketIds = useMemo(() => {
    if (!authUser?.uid) return [];
    return tickets
      .filter((t) => t.studentUid === authUser.uid)
      .map((t) => t.id);
  }, [tickets, authUser?.uid]);

  const totalOpenTickets = tickets.filter((t) => t.status === "Open").length;
  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const departmentList = Object.values(DEPARTMENTS);

  async function handleAddTicket(newTicket) {
    const ticketWithTimeline = {
      ...newTicket,
      votedBy: [],
      timeline: newTicket.timeline || [
        {
          action: `Ticket created & routed to ${newTicket.category}`,
          at: newTicket.createdAt || new Date().toISOString(),
        },
      ],
    };
    const saved = await createTicketInDb(ticketWithTimeline);
    const finalId = saved?.id || newTicket.id;
    const finalCategory = saved?.category || newTicket.category;
    const finalSeverity = saved?.severity || newTicket.severity;
    const finalSummary = saved?.summary || newTicket.summary;
    const finalEmergencyType = saved?.emergencyType ?? newTicket.emergencyType ?? null;

    if (finalSeverity === "Critical" || finalEmergencyType) {
      sendBrowserNotification(
        `[${finalEmergencyType || finalSeverity}] ${finalId}`,
        finalSummary
      );
      if (typeof navigator === "undefined" || navigator.onLine) {
        getFirebaseAuthHeaders()
          .then((headers) =>
            fetch(apiUrl("/api/alert"), {
              method: "POST",
              headers,
              body: JSON.stringify({
                ticketId: finalId,
                category: finalCategory,
                severity: finalSeverity,
                summary: finalSummary,
                pocEmail: DEPARTMENTS[finalCategory]?.email,
                emergencyType: finalEmergencyType,
              }),
            })
          )
          .catch(() => {});
      }
    }
    return saved;
  }

  async function handleUpvoteTicket(ticketId) {
    if (!authUser?.uid) return;
    const alreadyVoted = Boolean(userVotes[ticketId]);
    const prevTickets = tickets;

    // Optimistic UI update for instant feedback
    setTickets((curr) =>
      curr.map((t) => {
        if (t.id !== ticketId) return t;
        const votedBy = Array.isArray(t.votedBy) ? t.votedBy : [];
        return {
          ...t,
          upvotes: alreadyVoted
            ? Math.max(0, (t.upvotes ?? 0) - 1)
            : (t.upvotes ?? 0) + 1,
          votedBy: alreadyVoted
            ? votedBy.filter((id) => id !== authUser.uid)
            : [...votedBy.filter((id) => id !== authUser.uid), authUser.uid],
        };
      })
    );

    try {
      await toggleTicketVoteInDb(ticketId, authUser.uid, alreadyVoted);
    } catch {
      setTickets(prevTickets);
    }
  }

  async function handleUpdateTicket(ticketId, updates) {
    const existing = tickets.find((t) => t.id === ticketId);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const isWatched =
      existing.studentUid === authUser?.uid || Boolean(userVotes[ticketId]);

    if (isWatched && updates.status && updates.status !== existing.status) {
      sendBrowserNotification(`Ticket ${ticketId} Updated`, `Moved to ${updates.status}: ${existing.summary}`);
      setNotifications((prev) => [
        {
          id: `${ticketId}-${Date.now()}`,
          ticketId,
          message: `${ticketId} ("${existing.summary}") moved to ${updates.status}`,
          at: nowIso,
          read: false,
        },
        ...prev.slice(0, 19),
      ]);
    }

    const actor = userProfile?.name ? ` (${userProfile.name})` : "";
    const events = [
      ...(existing.timeline || [
        { action: "Ticket created", at: existing.createdAt },
      ]),
    ];
    if (updates.status && updates.status !== existing.status) {
      events.push({
        action: `Status changed to ${updates.status}${actor}`,
        at: nowIso,
      });
    }
    if (updates.severity && updates.severity !== existing.severity) {
      events.push({
        action: `Severity updated to ${updates.severity}${actor}`,
        at: nowIso,
      });
    }
    if (updates.category && updates.category !== existing.category) {
      events.push({
        action: `Re-routed from ${existing.category} to ${updates.category}${actor}`,
        at: nowIso,
      });
    }
    if (updates.remark && updates.remark !== existing.remark) {
      events.push({ action: `Official remark added${actor}`, at: nowIso });
    }
    if (
      typeof updates.rating === "number" &&
      updates.rating !== existing.rating
    ) {
      events.push({
        action: `Student rated resolution ${updates.rating}/5 ★`,
        at: nowIso,
      });
    }

    const adminAuth = unlockedDepts.DEAN
      ? { deptKey: "DEAN", passcode: DEPARTMENTS.DEAN?.passcode }
      : unlockedDepts[existing.category]
      ? {
          deptKey: existing.category,
          passcode: DEPARTMENTS[existing.category]?.passcode,
        }
      : null;

    const prevTickets = tickets;
    setTickets((curr) =>
      curr.map((t) =>
        t.id === ticketId ? { ...t, ...updates, timeline: events } : t
      )
    );

    try {
      await updateTicketInDb(ticketId, { ...updates, timeline: events }, adminAuth);
    } catch {
      setTickets(prevTickets);
    }
  }

  async function handleDeleteTicket(ticketId) {
    const existing = tickets.find((t) => t.id === ticketId);
    if (!existing) return null;

    const prevTickets = tickets;
    setTickets((curr) => curr.filter((t) => t.id !== ticketId));

    try {
      const res = await deleteTicketInDb(ticketId);
      const deptName =
        res?.deptName || DEPARTMENTS[existing.category]?.name || existing.category;
      const deptEmail =
        res?.deptEmail || DEPARTMENTS[existing.category]?.email || "";
      setNotifications((prev) => [
        {
          id: `del-${ticketId}-${Date.now()}`,
          ticketId,
          message: `Query ${ticketId} withdrawn — message sent to ${deptName}${
            deptEmail ? ` (${deptEmail})` : ""
          }`,
          at: new Date().toISOString(),
          read: false,
        },
        ...prev.slice(0, 19),
      ]);
      return res;
    } catch (err) {
      setTickets(prevTickets);
      throw err;
    }
  }

  async function handleUnlockDept(deptKey) {
    setUnlockedDepts((prev) => ({ ...prev, [deptKey]: true }));
    const passcode = DEPARTMENTS[deptKey]?.passcode;
    if (passcode) {
      const phones = await fetchDepartmentPhones(deptKey, passcode);
      setDeptPhones((prev) => ({ ...prev, ...phones }));
      if (deptKey === "DEAN") {
        await runSlaEscalation();
      }
    }
  }

  function handleLockDept(deptKey) {
    setUnlockedDepts((prev) => {
      const next = { ...prev };
      delete next[deptKey];
      return next;
    });
  }

  function handleMarkAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  async function handleSignOut() {
    setUnlockedDepts({});
    setActiveTab("STUDENT");
    await signOutUser();
  }

  const backgroundLayer = null;

  // 1. Auth Loading
  if (authUser === undefined || (authUser && userProfile === undefined)) {
    return (
      <div className="relative min-h-screen text-slate-800">
        {backgroundLayer}
        <div className="relative z-10 flex min-h-screen items-center justify-center">
          <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-6 py-4 text-sm font-medium text-slate-700 shadow-lg backdrop-blur-md">
            Loading Student Portal...
          </div>
        </div>
      </div>
    );
  }

  // 2. Not Signed In -> Login
  if (!authUser) {
    return (
      <div className="relative min-h-screen text-slate-800">
        {backgroundLayer}
        <div className="relative z-10 pt-14 sm:pt-0">
          <AuthGate />
        </div>
      <button
        type="button"
        onClick={() => setShowEmergencyModal(true)}
        className="fixed top-3 right-3 z-30 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-300 bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition hover:bg-rose-700 sm:top-4 sm:right-4"
      >
        <span>🚨</span>
        <span>Emergency Helplines</span>
      </button>
      <Suspense fallback={null}>
      <EmergencyModal
        isOpen={showEmergencyModal}
        userPhone={userProfile?.phoneNumber}
        onClose={() => setShowEmergencyModal(false)}
      />
      <UserProfileModal
        isOpen={showProfileModal}
        authUser={authUser}
        userProfile={userProfile}
        tickets={tickets}
        onProfileUpdated={(updated) => setUserProfile(updated)}
        onClose={() => setShowProfileModal(false)}
      />
      </Suspense>
      </div>
    );
  }

  // 3. First-Time User -> Profile Setup
  if (!userProfile) {
    return (
      <div className="relative min-h-screen text-slate-800">
        {backgroundLayer}
        <div className="relative z-10 pt-14 sm:pt-0">
          <ProfileSetup
            authUser={authUser}
            onProfileSaved={(profile) => setUserProfile(profile)}
          />
        </div>
      <button
        type="button"
        onClick={() => setShowEmergencyModal(true)}
        className="fixed top-3 right-3 z-30 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-300 bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition hover:bg-rose-700 sm:top-4 sm:right-4"
      >
        <span>🚨</span>
        <span>Emergency Helplines</span>
      </button>
      <Suspense fallback={null}>
      <EmergencyModal
        isOpen={showEmergencyModal}
        userPhone={userProfile?.phoneNumber}
        onClose={() => setShowEmergencyModal(false)}
      />
      <UserProfileModal
        isOpen={showProfileModal}
        authUser={authUser}
        userProfile={userProfile}
        tickets={tickets}
        onProfileUpdated={(updated) => setUserProfile(updated)}
        onClose={() => setShowProfileModal(false)}
      />
      </Suspense>
      </div>
    );
  }

  // 4. Authenticated Portal
  return (
    <div className="relative min-h-screen text-slate-800">
      {backgroundLayer}

      <div className="relative z-10 min-h-screen">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white shadow-xs">
          <div className="mx-auto max-w-[1440px] px-3.5 sm:px-6 lg:px-8">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 py-3 sm:gap-3 sm:py-3.5">
              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-xs font-extrabold tracking-tight text-white shadow-sm shadow-indigo-500/25 ring-1 ring-white/50 sm:h-10 sm:w-10 sm:text-sm">
                  SP
                </div>
                <div className="min-w-0">
                  <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-xl">
                    Student Portal
                  </h1>
                  <p className="truncate text-[11px] text-slate-500 sm:text-xs">
                    Query Raising &amp; Department Segregation
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                {(!isOnline || offlineQueue.length > 0) && (
                  <div className="flex items-center gap-2 rounded-full border border-amber-200/80 bg-amber-50/90 px-3 py-1 text-xs font-medium text-amber-800 shadow-2xs">
                    <span>{isOnline ? "⏳" : "📡"}</span>
                    <span>
                      {!isOnline
                        ? `Offline Mode${offlineQueue.length > 0 ? ` · ${offlineQueue.length} queued` : ""}`
                        : `${offlineQueue.length} queued for sync`}
                    </span>
                    {isOnline && offlineQueue.length > 0 && (
                      <button
                        type="button"
                        onClick={() => syncOfflineQueue()}
                        className="cursor-pointer rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
                      >
                        Sync Now
                      </button>
                    )}
                  </div>
                )}
                {/* Theme Toggle (Light / Dark) */}
                <button
                  type="button"
                  onClick={() =>
                    setTheme((t) => (t === "dark" ? "light" : "dark"))
                  }
                  data-testid="theme-toggle-btn"
                  aria-label={
                    theme === "dark"
                      ? "Switch to light mode"
                      : "Switch to dark mode"
                  }
                  title={
                    theme === "dark"
                      ? "Switch to light mode"
                      : "Switch to dark mode"
                  }
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-full border border-slate-200/80 bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all duration-150 hover:bg-white active:scale-[0.98]"
                >
                  <span>{theme === "dark" ? "☀️" : "🌙"}</span>
                  <span className="hidden sm:inline">
                    {theme === "dark" ? "Light" : "Dark"}
                  </span>
                </button>

                {/* Dedicated Emergency Helplines Button */}
                <button
                  type="button"
                  onClick={() => setShowEmergencyModal(true)}
                  data-testid="emergency-btn"
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-rose-300/80 bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-rose-500/20 transition-all duration-150 hover:bg-rose-700 active:scale-[0.98] sm:px-3.5"
                >
                  <span>🚨</span>
                  <span>Emergency</span>
                </button>

                {/* Logged-In Profile Pill (click to open Profile) + Sign Out */}
                <div className="flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/90 px-2.5 py-1 text-xs shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setShowProfileModal(true)}
                    data-testid="open-profile-btn"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-1.5 py-0.5 font-semibold text-slate-800 transition hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    <span>👤</span>
                    <span className="max-w-[110px] truncate sm:max-w-[180px]">{userProfile.name}</span>
                    <span className="hidden font-normal text-slate-400 sm:inline">
                      · {userProfile.rollNumber}
                    </span>
                    <span className="rounded bg-indigo-50 px-1.5 py-0.2 text-[10px] font-medium text-indigo-700">
                      Profile
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="cursor-pointer rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-700"
                  >
                    Sign Out
                  </button>
                </div>

                {/* Notification Bell */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowNotifs((v) => !v)}
                    aria-label="Toggle notifications"
                    className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-white"
                  >
                    <span>🔔</span>
                    {unreadNotifCount > 0 && (
                      <span
                        data-testid="notif-badge"
                        className="rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold text-white"
                      >
                        {unreadNotifCount}
                      </span>
                    )}
                  </button>

                  {showNotifs && (
                    <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900">
                          Status Updates
                        </span>
                        {typeof Notification !== "undefined" && Notification.permission === "default" && (
                          <button
                            type="button"
                            onClick={() => Notification.requestPermission()}
                            className="cursor-pointer text-[11px] font-medium text-emerald-600 hover:underline"
                          >
                            Enable browser alerts
                          </button>
                        )}
                        {notifications.length > 0 && (
                          <button
                            type="button"
                            onClick={handleMarkAllRead}
                            className="cursor-pointer text-[11px] font-medium text-indigo-600 hover:underline"
                          >
                            Mark all read
                          </button>
                        )}
                      </div>
                      {notifications.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-400">
                          No status updates yet for your submitted or upvoted
                          tickets.
                        </p>
                      ) : (
                        <ul className="max-h-56 space-y-2 overflow-y-auto">
                          {notifications.map((n) => (
                            <li
                              key={n.id}
                              className={`rounded-xl border px-3 py-2 text-xs ${
                                n.read
                                  ? "border-slate-100 bg-slate-50/70 text-slate-500"
                                  : "border-indigo-100 bg-indigo-50/70 text-slate-800"
                              }`}
                            >
                              <p className="font-medium">{n.message}</p>
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                {new Date(n.at).toLocaleTimeString()}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 rounded-full border border-rose-200/80 bg-rose-50/90 px-3 py-1.5 text-xs font-medium text-rose-700 shadow-2xs sm:px-3.5">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  <span className="hidden sm:inline">Open Tickets</span>
                  <span className="sm:hidden">Open</span>
                  <span
                    data-testid="total-open-badge"
                    className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums text-rose-700 shadow-2xs ring-1 ring-rose-200/70"
                  >
                    {totalOpenTickets}
                  </span>
                </div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <nav aria-label="Portal sections" className="pb-3">
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1.5 shadow-inner">
                <button
                  type="button"
                  onClick={() => setActiveTab("STUDENT")}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
                    activeTab === "STUDENT"
                      ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                  }`}
                >
                  <span>Student Portal</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      activeTab === "STUDENT"
                        ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/60"
                        : "bg-slate-200/80 text-slate-600"
                    }`}
                  >
                    {totalOpenTickets}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("LEADERBOARD")}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
                    activeTab === "LEADERBOARD"
                      ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                  }`}
                >
                  <span>🏆</span>
                  <span>Leaderboard</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("ANALYTICS")}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
                    activeTab === "ANALYTICS"
                      ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                  }`}
                >
                  <span>📊</span>
                  <span>Analytics</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("PROFILE")}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
                    activeTab === "PROFILE"
                      ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                  }`}
                >
                  <span>👤</span>
                  <span>Profile</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("EMERGENCY")}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all ${
                    activeTab === "EMERGENCY"
                      ? "bg-rose-600 text-white shadow-sm ring-1 ring-rose-500"
                      : "bg-rose-50/80 text-rose-700 hover:bg-rose-100/80"
                  }`}
                >
                  <span>🚨</span>
                  <span>Emergency</span>
                </button>

                {departmentList.map((dept) => {
                  const isUnlocked = Boolean(unlockedDepts[dept.key]);
                  const isActive = activeTab === dept.key;
                  const deptOpenCount =
                    dept.key === "DEAN"
                      ? totalOpenTickets
                      : tickets.filter(
                          (t) => t.category === dept.key && t.status === "Open"
                        ).length;

                  return (
                    <button
                      key={dept.key}
                      type="button"
                      onClick={() => setActiveTab(dept.key)}
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
                        isActive
                          ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80"
                          : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                      }`}
                    >
                      <span aria-label={isUnlocked ? "Unlocked" : "Locked"}>
                        {isUnlocked ? "🔓" : "🔒"}
                      </span>
                      <span>{dept.key}</span>
                      {deptOpenCount > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                            isActive
                              ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200/70"
                              : "bg-rose-50/90 text-rose-600"
                          }`}
                        >
                          {deptOpenCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-3.5 py-5 sm:px-6 sm:py-6 lg:px-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            <div className="min-w-0 lg:col-span-9">
              <Suspense fallback={<div className="rounded-2xl border border-slate-200/80 bg-white/90 p-8 text-center text-sm text-slate-500 shadow-sm">Loading section...</div>}>
              {activeTab === "STUDENT" ? (
                <StudentPortal
                  onOpenEmergency={() => setShowEmergencyModal(true)}
                  authUser={authUser}
                  userProfile={userProfile}
                  tickets={tickets}
                  userVotes={userVotes}
                  myTicketIds={myTicketIds}
                  onAddTicket={handleAddTicket}
                  onUpvoteTicket={handleUpvoteTicket}
                  onDeleteTicket={handleDeleteTicket}
                  onRateTicket={(id, rating) => handleUpdateTicket(id, { rating })}
                />
              ) : activeTab === "LEADERBOARD" ? (
                <LeaderboardSection
                  deptPhones={deptPhones}
                  tickets={tickets}
                  userVotes={userVotes}
                  unlockedDepts={unlockedDepts}
                  onUpvoteTicket={handleUpvoteTicket}
                  onUpdateTicket={handleUpdateTicket}
                  onNavigateToDept={(deptKey) => setActiveTab(deptKey)}
                />
              ) : activeTab === "ANALYTICS" ? (
                <AnalyticsSection tickets={tickets} />
              ) : activeTab === "PROFILE" ? (
                <UserProfileSection
                  authUser={authUser}
                  userProfile={userProfile}
                  tickets={tickets}
                  onProfileUpdated={(updated) => setUserProfile(updated)}
                />
              ) : activeTab === "EMERGENCY" ? (
                <EmergencyDirectorySection userPhone={userProfile?.phoneNumber} />
              ) : (
                <DepartmentSection
                  deptPhones={deptPhones}
                  key={activeTab}
                  department={DEPARTMENTS[activeTab]}
                  userProfile={userProfile}
                  tickets={tickets}
                  unlockedDepts={unlockedDepts}
                  onUnlock={handleUnlockDept}
                  onLock={handleLockDept}
                  onUpdateTicket={handleUpdateTicket}
                />
              )}
              </Suspense>
            </div>
            <aside className="min-w-0 lg:col-span-3 lg:sticky lg:top-28 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto">
              <AnnouncementPanel
                isDeanUnlocked={Boolean(unlockedDepts.DEAN)}
                deanName={userProfile?.name || DEPARTMENTS.DEAN?.pocName}
                onOpenDean={() => setActiveTab("DEAN")}
              />
            </aside>
          </div>
        </main>
      </div>
      <Suspense fallback={null}>
      <EmergencyModal
        isOpen={showEmergencyModal}
        userPhone={userProfile?.phoneNumber}
        onClose={() => setShowEmergencyModal(false)}
      />
      <UserProfileModal
        isOpen={showProfileModal}
        authUser={authUser}
        userProfile={userProfile}
        tickets={tickets}
        onProfileUpdated={(updated) => setUserProfile(updated)}
        onClose={() => setShowProfileModal(false)}
      />
      </Suspense>
    </div>
  );
}