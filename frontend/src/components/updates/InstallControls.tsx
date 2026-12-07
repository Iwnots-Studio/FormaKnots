"use client";

import { AlertTriangle, CheckCircle2, Download, ExternalLink, Loader2, ShieldAlert } from "lucide-react";
import { formatBytes } from "@/lib/updates/assets";
import { updateCopy, type UpdateLocale } from "@/lib/updates/copy";
import type { NativeOs } from "@/lib/platform/nativeOs";
import type { UpdateInstaller } from "./useUpdateInstaller";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const BTN = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
export const PRIMARY_BTN = `${BTN} bg-blue-600 text-white hover:bg-blue-700`;
export const SECONDARY_BTN = `${BTN} border border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800`;

interface Props {
  locale: UpdateLocale;
  installer: UpdateInstaller;
  os: NativeOs | null;
  /** Opens the release page (fallback when in-app install is not possible). */
  onOpenRelease: () => void;
  /** When given, a "Later" button is shown (confirmation dialog). */
  onLater?: () => void;
}

/** Buttons and status for the in-app install. Used by the launch dialog and by the Updates page. */
export function InstallControls({ locale, installer, os, onOpenRelease, onLater }: Props) {
  const c = updateCopy[locale].install;
  const { state, canInstall, support } = installer;
  const warn = os === "android" ? c.warnAndroid : c.warnDesktop;

  const later = onLater ? (
    <button type="button" className={SECONDARY_BTN} onClick={onLater}>
      {c.later}
    </button>
  ) : null;
  const releasePage = (
    <button type="button" className={SECONDARY_BTN} onClick={onOpenRelease}>
      <ExternalLink className="h-4 w-4" aria-hidden="true" />
      {c.openRelease}
    </button>
  );

  if (state.kind === "running") {
    const pct = state.total && state.total > 0 ? Math.min(100, Math.round((state.downloaded / state.total) * 100)) : null;
    return (
      <div aria-live="polite">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {c.phases[state.phase]}
        </p>
        <div
          role="progressbar"
          aria-label={c.phases[state.phase]}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
          className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
        >
          <div
            className={`h-full rounded-full bg-blue-600 motion-safe:transition-[width] ${pct === null ? "w-1/3 animate-pulse motion-reduce:animate-none" : ""}`}
            style={pct === null ? undefined : { width: `${pct}%` }}
          />
        </div>
        <p className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
          {pct !== null ? `${c.progress(pct)} · ${formatBytes(state.downloaded)} / ${formatBytes(state.total ?? 0)}` : state.downloaded > 0 ? formatBytes(state.downloaded) : " "}
        </p>
      </div>
    );
  }

  if (state.kind === "restarting") {
    return (
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400" aria-live="polite">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        {c.restarting}
      </p>
    );
  }

  if (state.kind === "needs_permission") {
    return (
      <div>
        <p className="flex gap-2 text-sm text-slate-700 dark:text-slate-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          {c.needsPermission}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className={PRIMARY_BTN} onClick={() => void installer.resume()}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {c.permissionDone}
          </button>
          {later}
        </div>
      </div>
    );
  }

  if (state.kind === "installer_opened") {
    return (
      <div>
        <p className="text-sm text-slate-700 dark:text-slate-200">{c.installerOpened}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className={PRIMARY_BTN} onClick={() => void installer.resume()}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {c.installAgain}
          </button>
          {later ? (
            <button type="button" className={SECONDARY_BTN} onClick={onLater}>
              {c.close}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div>
        <p role="alert" className="flex gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {c.errors[state.code]}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {canInstall ? (
            <button type="button" className={PRIMARY_BTN} onClick={() => installer.reset()}>
              {c.retry}
            </button>
          ) : null}
          {releasePage}
          {later}
        </div>
      </div>
    );
  }

  // idle
  if (support !== null && !canInstall) {
    return (
      <div>
        <p className="text-sm text-slate-700 dark:text-slate-200">{c.errors[support.reason ?? "unsupported"]}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          {releasePage}
          {later}
        </div>
      </div>
    );
  }
  return (
    <div>
      <p className="text-sm text-slate-600 dark:text-slate-300">{warn}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={PRIMARY_BTN} onClick={() => void installer.start()} disabled={!canInstall}>
          <Download className="h-4 w-4" aria-hidden="true" />
          {c.now}
        </button>
        {later}
      </div>
    </div>
  );
}
