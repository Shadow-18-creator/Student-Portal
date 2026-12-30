import { initializeApp } from "firebase/app";
import {
  getAuth,
  OAuthProvider,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { INITIAL_TICKETS } from "../department.js";
import { idbDeleteOutbox, idbGetAllOutbox, idbPutOutbox, idbSetMeta, registerBackgroundSync } from "./utils/offlineIdb.js";
import { decryptLocalJson, encryptLocalJson } from "./utils/localCrypto.js";
import { apiUrl } from "./utils/apiBase.js";
import {
  createSupabaseTicket,
  fetchDepartmentPhones,
  runSlaEscalation,
  uploadTicketAttachment,
  getSupabaseProfile,
  isSupabaseConfigured,
  saveSupabaseProfile,
  subscribeSupabaseTickets,
  toggleSupabaseVote,
  updateSupabaseTicket,
} from "./supabase.js";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId
);

let auth = null;
let microsoftProvider = null;
let firebaseApp = null;
let firestorePromise = null;

async function loadFirestore() {
  if (!firebaseApp) return null;
  if (!firestorePromise) {
    firestorePromise = import("firebase/firestore").then((fs) => ({
      ...fs,
      db: fs.getFirestore(firebaseApp),
    }));
  }
  return firestorePromise;
}

if (isFirebaseConfigured) {
  firebaseApp = initializeApp(firebaseConfig);
  auth = getAuth(firebaseApp);
  microsoftProvider = new OAuthProvider("microsoft.com");
  microsoftProvider.setCustomParameters({ prompt: "select_account" });
  if (typeof window !== "undefined") {
    const initAppCheck = () => {
      import("firebase/app-check")
        .then(({ initializeAppCheck, ReCaptchaEnterpriseProvider }) => {
          initializeAppCheck(firebaseApp, {
            provider: new ReCaptchaEnterpriseProvider(
              "6Ldax0YuAAAAACNjEbV7YYySzlyBq5OEOhVj7Aa9"
            ),
            isTokenAutoRefreshEnabled: true,
          });
        })
        .catch(() => {});
    };
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(initAppCheck, { timeout: 2500 });
    } else {
      setTimeout(initAppCheck, 1500);
    }
  }
}

export { auth, microsoftProvider, fetchDepartmentPhones, runSlaEscalation, uploadTicketAttachment };

// --- Local fallback storage keys (used only when Firebase env vars are not set) ---
const LOCAL_AUTH_KEY = "student_portal_local_auth";
const LOCAL_USERS_KEY = "student_portal_users";
const LOCAL_TICKETS_KEY = "student_portal_tickets";

if (typeof window !== "undefined" && isSupabaseConfigured) {
  idbSetMeta("supabaseConfig", {
    url: import.meta.env.VITE_SUPABASE_URL,
    key:
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  });
}

const OFFLINE_QUEUE_KEY = "student_portal_offline_queue";
const PROFILE_CACHE_PREFIX = "student_portal_cached_profile_";
const TICKETS_CACHE_KEY = "student_portal_tickets_cache";

function cleanTicketForIdb(t) { const c = { ...t }; delete c.pendingSync; return c; }

export async function getFirebaseAuthHeaders() {
  if (!isFirebaseConfigured || !auth?.currentUser) {
    throw new Error("Not authenticated with Firebase");
  }
  const token = await auth.currentUser.getIdToken();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

async function apiRequest(path, method, body) {
  const headers = await getFirebaseAuthHeaders();
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const res = await fetch(apiUrl(path), {
      method,
      headers,
      signal: controller?.signal,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        json.error || `API ${method} ${path} failed (${res.status})`
      );
    }
    return json;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "OUTBOX_SYNCED") {
      const syncedIds = event.data.syncedIds || [];
      const current = getOfflineQueue();
      const remaining = current.filter((t) => !syncedIds.includes(t.id));
      setOfflineQueue(remaining);
      window.dispatchEvent(new Event("supabase-refresh-tickets"));
    }
  });
}

async function queueTicketOffline(ticket) {
  const queuedTicket = { ...ticket, pendingSync: true };
  const existing = getOfflineQueue().filter((t) => t.id !== ticket.id);
  setOfflineQueue([queuedTicket, ...existing]);
  const prof = ticket.studentUid
    ? readLocal(PROFILE_CACHE_PREFIX + ticket.studentUid, null)
    : null;
  await idbPutOutbox({
    id: ticket.id,
    ticket: cleanTicketForIdb(queuedTicket),
    profile: prof,
  });
  await registerBackgroundSync();
  return queuedTicket;
}

export function getOfflineQueue() {
  return readLocal(OFFLINE_QUEUE_KEY, []);
}

function setOfflineQueue(queue) {
  writeLocal(OFFLINE_QUEUE_KEY, queue);
  window.dispatchEvent(new Event("offline-queue-change"));
}

export function subscribeOfflineQueue(callback) {
  callback(getOfflineQueue());
  const handler = () => callback(getOfflineQueue());
  window.addEventListener("offline-queue-change", handler);
  return () => window.removeEventListener("offline-queue-change", handler);
}

let isSyncingQueue = false;

export async function syncOfflineQueue() {
  if (typeof navigator !== "undefined" && !navigator.onLine) return 0;
  if (isFirebaseConfigured && !auth?.currentUser) return 0;
  if (isSyncingQueue) return 0;
  const queue = getOfflineQueue();
  if (!Array.isArray(queue) || queue.length === 0) return 0;

  isSyncingQueue = true;
  const remaining = [];
  let syncedCount = 0;
  try {

  const syncedList = [];
  for (const ticket of queue) {
    try {
      const cleanTicket = { ...ticket };
      delete cleanTicket.pendingSync;
      if (isSupabaseConfigured) {
        if (isFirebaseConfigured && auth?.currentUser) {
          const cachedProf = cleanTicket.studentUid
            ? await decryptLocalJson(PROFILE_CACHE_PREFIX + cleanTicket.studentUid, null)
            : null;
          if (cachedProf) {
            await apiRequest("/api/profile", "POST", cachedProf).catch(() => {});
          }
          const res = await apiRequest("/api/tickets", "POST", cleanTicket);
          if (res?.id) {
            cleanTicket.id = res.id;
            if (res.category) cleanTicket.category = res.category;
            if (res.severity) cleanTicket.severity = res.severity;
            if (res.summary) cleanTicket.summary = res.summary;
          }
        } else {
          await createSupabaseTicket(cleanTicket);
        }
      } else if (isFirebaseConfigured) {
        const fs = await loadFirestore();
        if (fs) {
          await fs.setDoc(fs.doc(fs.db, "tickets", cleanTicket.id), {
            ...cleanTicket,
            votedBy: cleanTicket.votedBy || [],
          });
        }
      }
      await idbDeleteOutbox(cleanTicket.id);
      syncedList.push(cleanTicket);
      syncedCount++;
    } catch {
      remaining.push(ticket);
    }
  }

  if (syncedList.length > 0) {
    const cachedTickets = readLocal(TICKETS_CACHE_KEY, INITIAL_TICKETS);
    const mergedCache = [
      ...syncedList,
      ...cachedTickets.filter((t) => !syncedList.some((s) => s.id === t.id)),
    ];
    writeLocal(TICKETS_CACHE_KEY, mergedCache);
  }

  setOfflineQueue(remaining);
  window.dispatchEvent(new Event("local-tickets-change"));
  if (syncedCount > 0) {
    window.dispatchEvent(new Event("supabase-refresh-tickets"));
  }
  return syncedCount;
  } finally {
    isSyncingQueue = false;
  }
}

function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage errors
  }
}

// --- Auth Helpers ---
export function subscribeAuth(callback) {
  if (isFirebaseConfigured && auth) {
    return onAuthStateChanged(auth, callback);
  }
  callback(readLocal(LOCAL_AUTH_KEY, null));
  const onStorage = () => callback(readLocal(LOCAL_AUTH_KEY, null));
  window.addEventListener("local-auth-change", onStorage);
  return () => window.removeEventListener("local-auth-change", onStorage);
}

export async function signInWithMicrosoft(demoEmailInput) {
  if (isFirebaseConfigured && auth && microsoftProvider) {
    const result = await signInWithPopup(auth, microsoftProvider);
    return result.user;
  }

  // Local demo Google sign-in fallback when Firebase env vars are not configured
  const email = (demoEmailInput || "student@college.edu").trim().toLowerCase();
  const uid = "local-" + email.replace(/[^a-z0-9]/g, "_");
  const demoUser = {
    uid,
    email,
    displayName: email.split("@")[0].replace(/[._]/g, " "),
    photoURL: "",
  };
  writeLocal(LOCAL_AUTH_KEY, demoUser);
  window.dispatchEvent(new Event("local-auth-change"));
  return demoUser;
}


export async function signInWithEmail(emailInput, password) {
  const email = (emailInput || "").trim().toLowerCase();
  if (isFirebaseConfigured && auth) {
    const result = await signInWithEmailAndPassword(auth, email, password);
    return result.user;
  }
  const uid = "local-" + email.replace(/[^a-z0-9]/g, "_");
  const demoUser = {
    uid,
    email,
    displayName: email.split("@")[0].replace(/[._]/g, " "),
    photoURL: "",
  };
  writeLocal(LOCAL_AUTH_KEY, demoUser);
  window.dispatchEvent(new Event("local-auth-change"));
  return demoUser;
}

export async function registerWithEmail(emailInput, password) {
  const email = (emailInput || "").trim().toLowerCase();
  if (isFirebaseConfigured && auth) {
    const result = await createUserWithEmailAndPassword(auth, email, password);
    return result.user;
  }
  return signInWithEmail(email, password);
}


const EMAIL_FOR_SIGNIN_KEY = "emailForSignIn";

export async function sendEmailSignInLink(emailInput) {
  const email = (emailInput || "").trim().toLowerCase();
  if (isFirebaseConfigured && auth) {
    const actionCodeSettings = {
      url: window.location.origin,
      handleCodeInApp: true,
    };
    await sendSignInLinkToEmail(auth, email, actionCodeSettings);
    window.localStorage.setItem(EMAIL_FOR_SIGNIN_KEY, email);
    return;
  }
  // Local demo fallback signs in directly
  return signInWithEmail(email, "demo123");
}

export async function completeEmailLinkSignIn() {
  if (!isFirebaseConfigured || !auth) return null;
  if (!isSignInWithEmailLink(auth, window.location.href)) return null;

  let email = window.localStorage.getItem(EMAIL_FOR_SIGNIN_KEY);
  if (!email) {
    email = window.prompt("Please confirm your College Email ID to complete sign-in:");
  }
  if (!email) return null;

  const result = await signInWithEmailLink(auth, email.trim(), window.location.href);
  window.localStorage.removeItem(EMAIL_FOR_SIGNIN_KEY);
  window.history.replaceState({}, document.title, window.location.pathname);
  return result.user;
}

export async function signOutUser() {
  if (isFirebaseConfigured && auth) {
    await signOut(auth);
    return;
  }
  try {
    localStorage.removeItem(LOCAL_AUTH_KEY);
  } catch {
    // Ignore
  }
  window.dispatchEvent(new Event("local-auth-change"));
}

// --- User Profile Helpers (Auto-Retrieval Source) ---
export async function getUserProfile(uid) {
  if (!uid) return null;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return await decryptLocalJson(PROFILE_CACHE_PREFIX + uid, null);
  }
  try {
    let profile = null;
    if (isSupabaseConfigured) {
      if (isFirebaseConfigured && auth?.currentUser) {
        const res = await apiRequest("/api/profile", "GET");
        profile = res.profile || null;
      } else {
        profile = await getSupabaseProfile(uid);
      }
    } else if (isFirebaseConfigured) {
      const fs = await loadFirestore();
      if (fs) {
        const snap = await fs.getDoc(fs.doc(fs.db, "users", uid));
        profile = snap.exists() ? snap.data() : null;
      }
    } else {
      const users = readLocal(LOCAL_USERS_KEY, {});
      profile = users[uid] || null;
    }
    if (profile) await encryptLocalJson(PROFILE_CACHE_PREFIX + uid, profile);
    return profile || (await decryptLocalJson(PROFILE_CACHE_PREFIX + uid, null));
  } catch {
    return await decryptLocalJson(PROFILE_CACHE_PREFIX + uid, null);
  }
}

async function _unused_getUserProfile_legacy(uid) {
  if (isFirebaseConfigured) {
    const fs = await loadFirestore();
    if (fs) {
      const snap = await fs.getDoc(fs.doc(fs.db, "users", uid));
      return snap.exists() ? snap.data() : null;
    }
  }
  const users = readLocal(LOCAL_USERS_KEY, {});
  return users[uid] || null;
}

export async function saveUserProfile(uid, profile) {
  await encryptLocalJson(PROFILE_CACHE_PREFIX + uid, { ...profile, uid });
  if (isSupabaseConfigured) {
    if (isFirebaseConfigured && auth?.currentUser) {
      const res = await apiRequest("/api/profile", "POST", profile);
      return res.profile;
    }
    return saveSupabaseProfile(uid, profile);
  }
  const record = {
    ...profile,
    uid,
    updatedAt: new Date().toISOString(),
  };
  if (isFirebaseConfigured) {
    const fs = await loadFirestore();
    if (fs) {
      await fs.setDoc(fs.doc(fs.db, "users", uid), record, { merge: true });
      return record;
    }
  }
  const users = readLocal(LOCAL_USERS_KEY, {});
  users[uid] = record;
  writeLocal(LOCAL_USERS_KEY, users);
  return record;
}

// --- Tickets Helpers ---
export function subscribeTickets(callback) {
  const emitWithOffline = (remoteList) => {
    const list = Array.isArray(remoteList) ? remoteList : [];
    writeLocal(TICKETS_CACHE_KEY, list.map((t) => ({ ...t, studentPhone: "" })));
    const queued = getOfflineQueue();
    const merged = [
      ...queued.filter((q) => !list.some((r) => r.id === q.id)),
      ...list,
    ];
    callback(merged);
  };

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    emitWithOffline(readLocal(TICKETS_CACHE_KEY, INITIAL_TICKETS));
  }

  const onQueueChange = () => {
    emitWithOffline(readLocal(TICKETS_CACHE_KEY, INITIAL_TICKETS));
  };
  window.addEventListener("offline-queue-change", onQueueChange);

  if (isSupabaseConfigured) {
    if (isFirebaseConfigured && auth?.currentUser) {
      let stopped = false;
      const fetchProtected = async () => {
        if (stopped) return;
        try {
          const res = await apiRequest("/api/tickets", "GET");
          if (!stopped && Array.isArray(res?.tickets)) {
            emitWithOffline(
              res.tickets.length > 0
                ? res.tickets
                : INITIAL_TICKETS.map((t) => ({ ...t, votedBy: [] }))
            );
          }
        } catch {
          // Fallback to sanitized public_tickets if API is unreachable
        }
      };
      fetchProtected();
      const onRefresh = () => fetchProtected();
      window.addEventListener("supabase-refresh-tickets", onRefresh);
      const timer = setInterval(() => {
        if (typeof document === "undefined" || document.visibilityState === "visible") {
          fetchProtected();
        }
      }, 20000);
      return () => {
        stopped = true;
        clearInterval(timer);
        window.removeEventListener("supabase-refresh-tickets", onRefresh);
        window.removeEventListener("offline-queue-change", onQueueChange);
      };
    }

    const unsub = subscribeSupabaseTickets(emitWithOffline);
    return () => {
      window.removeEventListener("offline-queue-change", onQueueChange);
      unsub();
    };
  }
  if (isFirebaseConfigured) {
    let unsub = null;
    let cancelled = false;
    loadFirestore().then((fs) => {
      if (cancelled || !fs) return;
      const q = fs.query(
        fs.collection(fs.db, "tickets"),
        fs.orderBy("createdAt", "desc")
      );
      unsub = fs.onSnapshot(q, async (snapshot) => {
        if (snapshot.empty) {
          const existing = await fs.getDocs(fs.collection(fs.db, "tickets"));
          if (existing.empty) {
            await Promise.all(
              INITIAL_TICKETS.map((t) =>
                fs.setDoc(fs.doc(fs.db, "tickets", t.id), { ...t, votedBy: [] })
              )
            );
            return;
          }
        }
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        callback(list);
      });
    });
    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }

  const initial = readLocal(LOCAL_TICKETS_KEY, null);
  const seeded = Array.isArray(initial) ? initial : INITIAL_TICKETS;
  if (!Array.isArray(initial)) {
    writeLocal(LOCAL_TICKETS_KEY, seeded);
  }
  callback(seeded);
  const onUpdate = () => callback(readLocal(LOCAL_TICKETS_KEY, INITIAL_TICKETS));
  window.addEventListener("local-tickets-change", onUpdate);
  return () => window.removeEventListener("local-tickets-change", onUpdate);
}

export async function createTicketInDb(ticket) {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  if (isOffline && (isSupabaseConfigured || isFirebaseConfigured)) {
    return await queueTicketOffline(ticket);
  }
  try {
    if (isSupabaseConfigured) {
      if (isFirebaseConfigured && auth?.currentUser) {
        const res = await apiRequest("/api/tickets", "POST", ticket);
        window.dispatchEvent(new Event("supabase-refresh-tickets"));
        return res;
      }
      return await createSupabaseTicket(ticket);
    }
    if (isFirebaseConfigured) {
      const fs = await loadFirestore();
      if (fs) {
        await fs.setDoc(fs.doc(fs.db, "tickets", ticket.id), {
          ...ticket,
          votedBy: ticket.votedBy || [],
        });
        return;
      }
    }
    const current = readLocal(LOCAL_TICKETS_KEY, INITIAL_TICKETS);
    writeLocal(LOCAL_TICKETS_KEY, [ticket, ...current]);
    window.dispatchEvent(new Event("local-tickets-change"));
  } catch (err) {
    if (isSupabaseConfigured || isFirebaseConfigured) {
      return await queueTicketOffline(ticket);
    }
    throw err;
  }
}

export async function updateTicketInDb(ticketId, updates, adminAuth = null) {
  if (isSupabaseConfigured) {
    if (isFirebaseConfigured && auth?.currentUser) {
      const action =
        typeof updates?.rating === "number" && Object.keys(updates).length <= 2
          ? "rate"
          : "admin_update";
      const res = await apiRequest("/api/tickets", "PATCH", {
        action,
        ticketId,
        updates,
        adminAuth,
      });
      window.dispatchEvent(new Event("supabase-refresh-tickets"));
      return res;
    }
    return updateSupabaseTicket(ticketId, updates);
  }
  if (isFirebaseConfigured) {
    const fs = await loadFirestore();
    if (fs) {
      await fs.updateDoc(fs.doc(fs.db, "tickets", ticketId), updates);
      return;
    }
  }
  const current = readLocal(LOCAL_TICKETS_KEY, INITIAL_TICKETS);
  const next = current.map((t) =>
    t.id === ticketId ? { ...t, ...updates } : t
  );
  writeLocal(LOCAL_TICKETS_KEY, next);
  window.dispatchEvent(new Event("local-tickets-change"));
}

export async function toggleTicketVoteInDb(ticketId, uid, alreadyVoted) {
  if (isSupabaseConfigured) {
    if (isFirebaseConfigured && auth?.currentUser) {
      const res = await apiRequest("/api/tickets", "PATCH", {
        action: "upvote",
        ticketId,
      });
      window.dispatchEvent(new Event("supabase-refresh-tickets"));
      return res;
    }
    return toggleSupabaseVote(ticketId, uid, alreadyVoted);
  }
  if (isFirebaseConfigured) {
    const fs = await loadFirestore();
    if (fs) {
      await fs.updateDoc(fs.doc(fs.db, "tickets", ticketId), {
        upvotes: fs.increment(alreadyVoted ? -1 : 1),
        votedBy: alreadyVoted ? fs.arrayRemove(uid) : fs.arrayUnion(uid),
      });
      return;
    }
  }
  const current = readLocal(LOCAL_TICKETS_KEY, INITIAL_TICKETS);
  const next = current.map((t) => {
    if (t.id !== ticketId) return t;
    const count = t.upvotes || 0;
    const votedBy = Array.isArray(t.votedBy) ? t.votedBy : [];
    return {
      ...t,
      upvotes: alreadyVoted ? Math.max(0, count - 1) : count + 1,
      votedBy: alreadyVoted
        ? votedBy.filter((id) => id !== uid)
        : [...votedBy, uid],
    };
  });
  writeLocal(LOCAL_TICKETS_KEY, next);
  window.dispatchEvent(new Event("local-tickets-change"));
}

export async function deleteTicketInDb(ticketId) {
  if (isSupabaseConfigured) {
    if (isFirebaseConfigured && auth?.currentUser) {
      const res = await apiRequest("/api/tickets", "DELETE", { ticketId });
      window.dispatchEvent(new Event("supabase-refresh-tickets"));
      return res;
    }
    throw new Error("Sign in required to delete a ticket");
  }
  if (isFirebaseConfigured) {
    const fs = await loadFirestore();
    if (fs) {
      await fs.deleteDoc?.(fs.doc(fs.db, "tickets", ticketId));
      return { ok: true, id: ticketId };
    }
  }
  const current = readLocal(LOCAL_TICKETS_KEY, INITIAL_TICKETS);
  writeLocal(
    LOCAL_TICKETS_KEY,
    current.filter((t) => t.id !== ticketId)
  );
  window.dispatchEvent(new Event("local-tickets-change"));
  return { ok: true, id: ticketId };
}