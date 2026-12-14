const SECRET_SEED = "StudentPortal-Local-AES-GCM-Key-v1";

async function deriveKey(saltText) {
  const enc = new TextEncoder();
  const keyMat = await crypto.subtle.importKey(
    "raw",
    enc.encode(SECRET_SEED),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: enc.encode(saltText),
      iterations: 10000,
      hash: "SHA-256",
    },
    keyMat,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptLocalJson(storageKey, data) {
  try {
    if (!crypto?.subtle) {
      localStorage.setItem(storageKey, JSON.stringify(data));
      return;
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(storageKey);
    const encoded = new TextEncoder().encode(JSON.stringify(data));
    const cipherBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      encoded
    );
    const payload = {
      v: 1,
      iv: btoa(String.fromCharCode(...iv)),
      ct: btoa(String.fromCharCode(...new Uint8Array(cipherBuf))),
    };
    localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Ignore storage/crypto errors
  }
}

export async function decryptLocalJson(storageKey, fallback = null) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== 1 || !parsed.iv || !parsed.ct) {
      return parsed ?? fallback;
    }
    if (!crypto?.subtle) return fallback;
    const iv = Uint8Array.from(atob(parsed.iv), (c) => c.charCodeAt(0));
    const ct = Uint8Array.from(atob(parsed.ct), (c) => c.charCodeAt(0));
    const key = await deriveKey(storageKey);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ct
    );
    return JSON.parse(new TextDecoder().decode(plainBuf));
  } catch {
    return fallback;
  }
}