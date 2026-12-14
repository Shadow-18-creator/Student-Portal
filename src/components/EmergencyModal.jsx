import { EMERGENCY_GROUPS } from "../utils/emergencyHelplines.js";

export function EmergencyAlertPopup({ emergencyType, onOpenAll }) {
  const group = emergencyType ? EMERGENCY_GROUPS[emergencyType] : null;
  if (!group) return null;

  return (
    <div
      role="alert"
      data-testid="emergency-popup"
      className="rounded-xl border-2 border-rose-300 bg-rose-50/90 p-3.5 text-xs text-rose-950 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-bold text-rose-800">
          <span>🚨</span>
          <span>{group.title} Detected</span>
        </span>
        {onOpenAll && (
          <button
            type="button"
            onClick={onOpenAll}
            className="cursor-pointer font-semibold text-rose-700 underline hover:text-rose-900"
          >
            All Helplines →
          </button>
        )}
      </div>
      <p className="mt-1 text-rose-800">{group.subtitle}</p>

      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[...group.tollFree, ...group.local].map((item) => (
          <a
            key={`${item.label}-${item.number}`}
            href={`tel:${item.number.replace(/[^+\d]/g, "")}`}
            className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-white px-2.5 py-2 transition hover:border-rose-400 hover:bg-rose-50"
          >
            <div className="min-w-0">
              <p className="truncate font-semibold text-slate-900">
                {item.label}
              </p>
              <p className="truncate text-[10px] text-slate-500">{item.note}</p>
            </div>
            <span className="shrink-0 rounded-md bg-rose-600 px-2 py-1 font-mono text-[11px] font-bold text-white">
              📞 {item.number}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

export default function EmergencyModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  const groups = Object.values(EMERGENCY_GROUPS);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="emergency-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
              <span>🚨</span>
              <span>Available Offline &amp; Online</span>
            </span>
            <h2
              id="emergency-modal-title"
              className="mt-2 text-xl font-bold text-slate-900"
            >
              Emergency Helplines Directory
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Tap any number below to call immediately (Toll-Free National &amp;
              Campus / Local Contacts).
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close emergency helplines"
            className="cursor-pointer rounded-lg px-2.5 py-1 text-sm font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {groups.map((group) => (
            <section
              key={group.key}
              className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4"
            >
              <h3 className="text-sm font-bold text-slate-900">
                {group.title}
              </h3>
              <p className="text-xs text-slate-500">{group.subtitle}</p>

              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                    Toll-Free Numbers
                  </p>
                  <div className="space-y-2">
                    {group.tollFree.map((item) => (
                      <a
                        key={`${item.label}-${item.number}`}
                        href={`tel:${item.number.replace(/[^+\d]/g, "")}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-2xs transition hover:border-rose-300 hover:bg-rose-50/40"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            {item.label}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {item.note}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 font-mono font-bold text-white">
                          📞 {item.number}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Campus &amp; Local Numbers
                  </p>
                  <div className="space-y-2">
                    {group.local.map((item) => (
                      <a
                        key={`${item.label}-${item.number}`}
                        href={`tel:${item.number.replace(/[^+\d]/g, "")}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {item.label}
                          </p>
                          <p className="truncate text-[10px] text-slate-500">
                            {item.note}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 font-mono font-semibold text-white">
                          📞 {item.number}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export function EmergencyDirectorySection() {
  const groups = Object.values(EMERGENCY_GROUPS);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-rose-200/80 bg-white/95 p-6 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.09)] ring-1 ring-white">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
          <span>🚨</span>
          <span>Available Offline &amp; Online</span>
        </span>
        <h2 className="mt-2 text-xl font-bold text-slate-900">
          Emergency Helplines Directory
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Tap any number below to call immediately—both Toll-Free National
          numbers and Campus / Local emergency contacts.
        </p>

        <div className="mt-5 space-y-5">
          {groups.map((group) => (
            <section
              key={group.key}
              className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4"
            >
              <h3 className="text-sm font-bold text-slate-900">
                {group.title}
              </h3>
              <p className="text-xs text-slate-500">{group.subtitle}</p>

              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                    Toll-Free Numbers
                  </p>
                  <div className="space-y-2">
                    {group.tollFree.map((item) => (
                      <a
                        key={`${item.label}-${item.number}`}
                        href={`tel:${item.number.replace(/[^+\d]/g, "")}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-2xs transition hover:border-rose-300 hover:bg-rose-50/40"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            {item.label}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {item.note}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 font-mono font-bold text-white">
                          📞 {item.number}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Campus &amp; Local Numbers
                  </p>
                  <div className="space-y-2">
                    {group.local.map((item) => (
                      <a
                        key={`${item.label}-${item.number}`}
                        href={`tel:${item.number.replace(/[^+\d]/g, "")}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {item.label}
                          </p>
                          <p className="truncate text-[10px] text-slate-500">
                            {item.note}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 font-mono font-semibold text-white">
                          📞 {item.number}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}