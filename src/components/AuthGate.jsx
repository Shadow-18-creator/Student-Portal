import { useState } from "react";
import { isFirebaseConfigured, signInWithMicrosoft } from "../firebase.js";

export default function AuthGate() {
  const [demoEmail, setDemoEmail] = useState("aarav.mehta@college.edu");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleGoogleLogin(e) {
    if (e) e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await signInWithMicrosoft(demoEmail);
    } catch (err) {
      const code = err?.code || "";
      if (
        code === "auth/configuration-not-found" ||
        code === "auth/operation-not-allowed"
      ) {
        setError(
          "Firebase Authentication / Microsoft provider is not enabled yet. In Firebase Console -> Authentication, click Get Started, enable Microsoft, and add this domain to Authorized domains."
        );
      } else {
        setError(
          err?.message || "Microsoft Outlook sign-in failed. Please try again."
        );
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
            Sign in with your College Outlook Email ID to raise queries, track tickets,
            or access department administration.
          </p>
        </div>

        <div className="p-6 sm:px-8">
          {!isFirebaseConfigured && (
            <div className="mb-4 rounded-xl border border-amber-200/80 bg-amber-50/80 p-3 text-xs text-amber-900">
              <p className="font-semibold">Local Demo Auth Mode</p>
              <p className="mt-0.5 text-amber-800">
                Add your <span className="font-mono">VITE_FIREBASE_*</span> keys
                to <span className="font-mono">.env</span> (see{" "}
                <span className="font-mono">.env.example</span>) to enable live
                Firebase Microsoft / Outlook Sign-In &amp; Firestore sync.
              </p>
            </div>
          )}

          <form onSubmit={handleGoogleLogin} className="space-y-4">
            {!isFirebaseConfigured && (
              <div>
                <label
                  htmlFor="demo-google-email"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  College Outlook Email ID (Demo Sign-In)
                </label>
                <input
                  id="demo-google-email"
                  type="email"
                  required
                  value={demoEmail}
                  onChange={(e) => setDemoEmail(e.target.value)}
                  placeholder="name@college.outlook.com"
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

            <button
              type="submit"
              disabled={loading}
              className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-600">
                G
              </span>
              <span>
                {loading
                  ? "Signing in..."
                  : isFirebaseConfigured
                  ? "Continue with College Outlook"
                  : "Continue with College Outlook (Demo)"}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}