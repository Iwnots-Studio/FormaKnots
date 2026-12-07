"use client";

import { CheckCircle2, RefreshCw, TriangleAlert } from "lucide-react";
import type { SyncReport } from "@/lib/sync/types";
import { syncCopy, type SyncLocale } from "@/lib/sync/copy";

export function SyncReportView({ locale, report, onDone }: { locale: SyncLocale; report: SyncReport; onDone: () => void }) {
  const c = syncCopy[locale];
  const applied = report.domains.reduce((n, d) => n + d.applied, 0);
  const touchedLocalState = report.domains.some((d) => d.applied > 0 && d.domain !== "vault");

  return (
    <section aria-live="polite" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-50">
        <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
        {c.doneTitle}
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">{c.peer(report.peerDevice)}</p>

      <ul className="space-y-2">
        {report.domains.map((d) => (
          <li key={d.domain} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{c.domain[d.domain].label}</p>
            {d.blocked ? (
              <p role="alert" className="mt-1 flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-300">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {c.blocked[d.blocked] ?? d.blocked}
              </p>
            ) : (
              <dl className="mt-1 grid grid-cols-4 gap-2 text-center font-mono text-sm text-slate-900 dark:text-slate-100">
                {([["received", d.received], ["sent", d.sent], ["applied", d.applied], ["skipped", d.skipped]] as const).map(([k, v]) => (
                  <div key={k}>
                    <dd className="text-base font-semibold">{v}</dd>
                    <dt className="font-sans text-[11px] text-slate-500 dark:text-slate-400">{c[k]}</dt>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>

      {applied === 0 && !report.domains.some((d) => d.blocked) ? <p className="text-sm text-slate-600 dark:text-slate-400">{c.nothing}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        {touchedLocalState ? (
          <div className="w-full">
            <p className="text-xs text-slate-600 dark:text-slate-400">{c.reloadHint}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {c.reload}
            </button>
          </div>
        ) : null}
        <button
          type="button"
          onClick={onDone}
          className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          {c.again}
        </button>
      </div>
    </section>
  );
}
