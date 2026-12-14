import { useState } from "react";
import { EMERGENCY_GROUPS } from "../utils/emergencyHelplines.js";

export function HelplineCard({ item, userPhone, badgeClass }) {
  const [routed, setRouted] = useState(false);
  const telHref = `tel:${item.number.replace(/[^+\d]/g, "")}`;

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-2xs transition hover:border-rose-300">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{item.label}</p>
          <p className="truncate text-[10px] text-slate-500">{item.note}</p>
        </div>
        <a
          href={telHref}
          onClick={() => {
            if (userPhone) setRouted(true);
          }}
          className={`shrink-0 rounded-lg px-2.5 py-1 font-mono font-bold text-white ${badgeClass}`}
        >
          📞 {item.number}
        </a>
      </div>
      {userPhone && (
        <div className="flex items-center justify-between border-t border-slate-100 pt-1 text-[10px] text-slate-500">
          <span>
            Caller ID:{" "}
            <span className="font-mono font-semibold text-slate-700">
              {userPhone}
            </span>
          </span>
          <a
            href={telHref}
            onClick={() => setRouted(true)}
            className="font-semibold text-indigo-600 hover:underline"
          >
            {routed ? `✓ Routing via ${userPhone}` : `Route Call →`}
          </a>
        </div>
      )}
    </div>
  );
}

export function EmergencyAlertPopup({ emergencyType, userPhone, onOpenAll }) {
  const group = emergencyType ? EMERGENCY_GROUPS[emergencyType] : null;
  if (!group) return null;

  return (
    <div
      role="alert"
      data-testid="emergency-popup"
      className="rounded-xl border-2 border-rose-300 bg-rose-50/90 p-3.5 text-xs text-rose-950 shadow-sm dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-bold text-rose-800 dark:text-rose-200">
          <span>🚨</span>
          <span>{group.title} Detected</span>
        </span>
        {onOpenAll && (
          <button
            type="button"
            onClick={onOpenAll}
            className="cursor-pointer font-semibold text-rose-700 underline hover:text-rose-900 dark:text-rose-300"
          >
            All Helplines →
          </button>
        )}
      </div>
      <p className="mt-1 text-rose-800 dark:text-rose-200">
        {group.subtitle}
        {userPhone ? ` · Routing from your number: ${userPhone}` : ""}
      </p>

      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[...group.tollFree, ...group.local].map((item) => (
          <HelplineCard
            key={`${item.label}-${item.number}`}
            item={item}
            userPhone={userPhone}
            badgeClass="bg-rose-600 hover:bg-rose-700"
          />
        ))}
      </div>
    </div>
  );
}
