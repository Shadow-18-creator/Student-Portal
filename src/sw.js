import { precacheAndRoute, cleanupOutdatedCaches } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { createHandlerBoundToURL } from "workbox-precaching";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

try {
  const handler = createHandlerBoundToURL("/index.html");
  registerRoute(new NavigationRoute(handler));
} catch {
  // Ignore if index.html is not in manifest during dev
}

const DB_NAME = "student-portal-offline-db";
const DB_VERSION = 1;
const OUTBOX_STORE = "outbox";
const META_STORE = "meta";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        db.createObjectStore(OUTBOX_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllOutbox(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readonly");
    const req = tx.objectStore(OUTBOX_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function getMeta(db, key) {
  return new Promise((resolve) => {
    const tx = db.transaction(META_STORE, "readonly");
    const req = tx.objectStore(META_STORE).get(key);
    req.onsuccess = () => resolve(req.result?.value || null);
    req.onerror = () => resolve(null);
  });
}

async function deleteOutbox(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readwrite");
    tx.objectStore(OUTBOX_STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function flushOutboxInBackground() {
  const db = await openDb();
  const cfg = await getMeta(db, "supabaseConfig");
  if (!cfg?.url || !cfg?.key) return;

  const items = await getAllOutbox(db);
  if (!items.length) return;

  const headers = {
    "Content-Type": "application/json",
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    Prefer: "resolution=merge-duplicates",
  };

  const syncedIds = [];
  for (const item of items) {
    const { ticket, profile } = item;
    if (!ticket) continue;

    if (profile && ticket.studentUid) {
      const profRes = await fetch(`${cfg.url}/rest/v1/profiles?on_conflict=uid`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          uid: ticket.studentUid,
          college_email: profile.collegeEmail || "",
          name: profile.name || "",
          branch: profile.branch || "",
          year: profile.year || "",
          section: profile.section || "",
          roll_number: profile.rollNumber || "",
          phone_number: profile.phoneNumber || "",
          google_email: profile.googleEmail || "",
          updated_at: new Date().toISOString(),
        }),
      });
      if (!profRes.ok) throw new Error("Profile sync failed");
    }

    const ticketRes = await fetch(`${cfg.url}/rest/v1/tickets?on_conflict=id`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        id: ticket.id,
        student_uid: ticket.studentUid || null,
        student_name: ticket.studentName,
        student_email: ticket.studentEmail || "",
        student_phone: ticket.studentPhone || "",
        student_profile: ticket.studentProfile || null,
        query_text: ticket.queryText,
        summary: ticket.summary,
        category: ticket.category,
        severity: ticket.severity,
        status: ticket.status,
        upvotes: ticket.upvotes ?? 0,
        voted_by: Array.isArray(ticket.votedBy) ? ticket.votedBy : [],
        remark: ticket.remark || "",
        attachment: ticket.attachment || null,
        rating: typeof ticket.rating === "number" ? ticket.rating : null,
        source: ticket.source || "Smart Rule Engine",
        timeline: Array.isArray(ticket.timeline) ? ticket.timeline : [],
        created_at: ticket.createdAt || new Date().toISOString(),
      }),
    });

    if (!ticketRes.ok) throw new Error("Ticket sync failed");
    await deleteOutbox(db, item.id);
    syncedIds.push(item.id);
  }
  if (syncedIds.length > 0) {
    const clients = await self.clients.matchAll({ type: "window" });
    for (const c of clients) {
      c.postMessage({ type: "OUTBOX_SYNCED", syncedIds });
    }
  }
}

self.addEventListener("sync", (event) => {
  if (event.tag === "sync-offline-tickets") {
    event.waitUntil(flushOutboxInBackground());
  }
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});