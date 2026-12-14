import { useState } from "react";
import { executeRecaptcha } from "../utils/recaptcha.js";
import {
  isFirebaseConfigured,
  registerWithEmail,
  sendEmailSignInLink,
  signInWithEmail,
} from "../firebase.js";

export default function AuthGate() {
  const [mode, setMode] = useState("signin"); // "signin" | "signup" | "link"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [linkSent, setLinkSent] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your College Outlook Email ID.");
      return;
    }
    if (mode !== "link" && !password) {
      setError("Please enter your password.");
      return;
    }
    if (mode === "signup" && !phoneNumber.trim()) {
      setError("Please enter your phone number.");
      return;
    }
    if (mode === "signup" && password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setError("");
    setLinkSent("");
    setLoading(true);
    try {
      await executeRecaptcha(mode === "signup" ? "SIGNUP" : "LOGIN");
      if (mode === "link") {
        await sendEmailSignInLink(trimmedEmail);
        setLinkSent(
          `Sign-in link sent to ${trimmedEmail}. Open the link from your inbox to sign in.`
        );
      } else if (mode === "signup") {
        try { sessionStorage.setItem("signup_phone_draft", phoneNumber.trim()); } catch {}
        await registerWithEmail(trimmedEmail, password);
      } else {
        await signInWithEmail(trimmedEmail, password);
      }
    } catch (err) {
      const code = err?.code || "";
      if (
        code === "auth/configuration-not-found" ||
        code === "auth/operation-not-allowed"
      ) {
        setError(
          "Email/Password (or Email Link) sign-in is not enabled yet. In Firebase Console -> Authentication -> Sign-in method, enable Email/Password (and Email link if using passwordless) and click Save."
        );
      } else if (
        code === "auth/invalid-credential" ||
        code === "auth/wrong-password" ||
        code === "auth/user-not-found"
      ) {
        setError(
          "Invalid email or password. If this is your first time, switch to Create Account or use Email Link."
        );
      } else if (code === "auth/email-already-in-use") {
        setError("An account with this email already exists. Switch to Sign In.");
      } else if (code === "auth/weak-password") {
        setError("Password should be at least 6 characters.");
      } else {
        setError(err?.message || "Authentication failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-[0_18px_45px_-15px_rgba(15,23,42,0.18)] ring-1 ring-white backdrop-blur-md">
        <div className="border-b border-slate-100 bg-gradient-to-b from-slate-50/90 to-white px-6 pt-7 pb-5 text-center sm:px-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-base font-bold text-white shadow-sm shadow-indigo-500/20">
            SP
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900">
            Student Portal
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in with your College Outlook Email ID to raise queries, track
            tickets, or manage departments.
          </p>
        </div>

        <div className="p-6 sm:px-8">
          {!isFirebaseConfigured && (
            <div className="mb-4 rounded-xl border border-amber-200/80 bg-amber-50/80 p-3 text-xs text-amber-900">
              <p className="font-semibold">Local Demo Auth Mode</p>
              <p className="mt-0.5 text-amber-800">
                Firebase env vars are not set; signing in uses local demo mode.
              </p>
            </div>
          )}

          {/* Sign In / Create Account / Email Link Switcher */}
          <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl border border-slate-200/70 bg-slate-100/75 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError("");
                setLinkSent("");
              }}
              className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === "signin"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError("");
                setLinkSent("");
              }}
              className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === "signup"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("link");
                setError("");
                setLinkSent("");
              }}
              className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === "link"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Email Link
            </button>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                College Outlook Email ID <span className="text-rose-500">*</span>
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                }}
                placeholder="name@college.outlook.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 shadow-inner placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
              />
            </div>

            {mode !== "link" && (
              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Password <span className="text-rose-500">*</span>
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 shadow-inner placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </div>
            )}

            {mode === "signup" && (
              <div>
                <label
                  htmlFor="auth-phone"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Phone Number <span className="text-rose-500">*</span>
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => {
                    setPhoneNumber(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 shadow-inner placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                />
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
              >
                {error}
              </p>
            )}

            {linkSent && (
              <p
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
              >
                {linkSent}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full cursor-pointer rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20 transition hover:bg-indigo-600 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? mode === "link"
                  ? "Sending Link..."
                  : mode === "signup"
                  ? "Creating Account..."
                  : "Signing In..."
                : mode === "link"
                ? "Send Sign-In Link"
                : mode === "signup"
                ? "Create Account & Continue"
                : "Sign In"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}