import { useState } from "react";
import { saveUserProfile } from "../firebase.js";

const YEAR_OPTIONS = [
  "1st Yr",
  "2nd Yr",
  "3rd Yr",
  "4th Yr",
  "Department Staff / Admin",
];

export default function ProfileSetup({ authUser, onProfileSaved }) {
  const [collegeEmail, setCollegeEmail] = useState(authUser?.email || "");
  const [name, setName] = useState(authUser?.displayName || "");
  const [branch, setBranch] = useState("");
  const [year, setYear] = useState("2nd Yr");
  const [section, setSection] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [phoneNumber, setPhoneNumber] = useState(() => {
    try { return sessionStorage.getItem("signup_phone_draft") || ""; } catch { return ""; }
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;

    const payload = {
      collegeEmail: collegeEmail.trim(),
      name: name.trim(),
      branch: branch.trim(),
      year: year.trim(),
      section: section.trim(),
      rollNumber: rollNumber.trim(),
      phoneNumber: phoneNumber.trim(),
      googleEmail: authUser?.email || "",
    };

    if (
      !payload.collegeEmail ||
      !payload.name ||
      !payload.branch ||
      !payload.year ||
      !payload.section ||
      !payload.rollNumber ||
      !payload.phoneNumber
    ) {
      setError("Please fill in all profile fields before continuing.");
      return;
    }

    setError("");
    setSaving(true);
    try {
      const saved = await saveUserProfile(authUser.uid, payload);
      onProfileSaved(saved);
    } catch (err) {
      setError(err?.message || "Failed to save profile. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-[0_18px_45px_-15px_rgba(15,23,42,0.18)] ring-1 ring-white backdrop-blur-md">
        <div className="border-b border-slate-100 bg-gradient-to-b from-indigo-50/60 to-white px-6 pt-6 pb-4 sm:px-8">
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
            First-Time Setup
          </span>
          <h2 className="mt-2 text-xl font-bold text-slate-900">
            Complete Your Campus Profile
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Your details are saved once and automatically attached whenever you
            raise a query.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-6 sm:px-8">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-name"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Mehta"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 shadow-inner focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                College Email ID <span className="text-rose-500">*</span>
              </label>
              <input
                id="profile-email"
                type="email"
                required
                value={collegeEmail}
                onChange={(e) => setCollegeEmail(e.target.value)}
                placeholder="name@college.edu"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 shadow-inner focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="profile-branch"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Branch / Department <span className="text-rose-500">*</span>
              </label>
              <input
                id="profile-branch"
                type="text"
                required
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="e.g. CSE"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 shadow-inner focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="profile-year"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Year / Role <span className="text-rose-500">*</span>
              </label>
              <select
                id="profile-year"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
              >
                {YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-section"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Class &amp; Section <span className="text-rose-500">*</span>
              </label>
              <input
                id="profile-section"
                type="text"
                required
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="e.g. CSE-A"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 shadow-inner focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="profile-roll"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Roll Number / ID <span className="text-rose-500">*</span>
              </label>
              <input
                id="profile-roll"
                type="text"
                required
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. 22CSE045"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 shadow-inner focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="profile-phone"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Phone Number (Private — visible only to admins &amp; used for emergency helpline routing) <span className="text-rose-500">*</span>
              </label>
              <input
                id="profile-phone"
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="e.g. +91 98765 43210"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 shadow-inner focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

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
            disabled={saving}
            className="w-full cursor-pointer rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20 transition hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Generating Profile..." : "Save Profile & Enter Portal"}
          </button>
        </form>
      </div>
    </div>
  );
}