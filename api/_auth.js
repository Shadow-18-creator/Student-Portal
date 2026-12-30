import crypto from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { createClient } from "@supabase/supabase-js";

const FIREBASE_PROJECT_ID =
  process.env.VITE_FIREBASE_PROJECT_ID || "student-portal-631b9";

const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
  )
);

export async function verifyFirebaseToken(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  if (!token) {
    throw new Error("Missing Authorization Bearer token");
  }

  const { payload } = await jwtVerify(token, JWKS, {
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    audience: FIREBASE_PROJECT_ID,
  });

  if (!payload.sub) {
    throw new Error("Invalid Firebase token subject");
  }

  return {
    uid: payload.sub,
    email: payload.email || "",
  };
}

export function getServiceSupabase() {
  const url = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Server Supabase credentials are not configured");
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function safeEqualSecret(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyDeptPasscode(deptKey, passcode, departments) {
  if (!deptKey || !passcode || !departments) return false;
  if (
    deptKey === "DEAN" &&
    safeEqualSecret(passcode, departments.DEAN?.passcode)
  ) {
    return true;
  }
  return safeEqualSecret(passcode, departments[deptKey]?.passcode);
}