"use client";

import { useState } from "react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { updateCopy } from "@/lib/updates/copy";
import { getAutoCheckEnabled, setAutoCheckEnabled } from "@/lib/updates/prefs";

/** Off switch of the launch-time check (ADR-007). Only rendered where the check can run (native apps). */
export function AutoCheckToggle() {
  const { locale } = useAppPrefs();
  const c = updateCopy[locale].auto;
  const [on, setOn] = useState(getAutoCheckEnabled);

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" aria-labelledby="upd-auto-title">
      <h2 id="upd-auto-title" className="text-sm font-bold text-slate-900 dark:text-slate-50">
        {c.title}
      </h2>
      <label className="mt-3 flex min-h-[44px] cursor-pointer items-center gap-3 text-sm font-semibold text-slate-900 dark:text-slate-50">
        <input
          type="checkbox"
          role="switch"
          checked={on}
          onChange={(e) => {
            setAutoCheckEnabled(e.target.checked);
            setOn(e.target.checked);
          }}
          className="h-5 w-5 shrink-0 accent-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        />
        {c.label}
      </label>
      <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{c.help}</p>
    </section>
  );
}
