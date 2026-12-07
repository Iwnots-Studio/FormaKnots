"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { getNativeOs, type NativeOs } from "@/lib/platform/nativeOs";
import { openReleaseUrl } from "@/lib/platform/openExternal";
import { getPlatformKind, type PlatformKind } from "@/lib/platform/runtime";
import { updateCopy } from "@/lib/updates/copy";
import { fetchLatestRelease, type LatestRelease } from "@/lib/updates/githubReleases";
import { checkOnLaunch } from "@/lib/updates/autoCheck";
import { getAutoCheckEnabled, getLastCheckMs, markChecked } from "@/lib/updates/prefs";
import { formatVersion, getInstalledVersion } from "@/lib/updates/version";
import { InstallControls } from "./InstallControls";
import { useUpdateInstaller } from "./useUpdateInstaller";

type Env = { kind: PlatformKind; os: NativeOs | null };
let envCache: Env | null = null;
const subscribeNever = () => () => undefined;
const getEnv = (): Env => (envCache ??= { kind: getPlatformKind(), os: getNativeOs() });
const getServerEnv = (): Env | null => null;

// One check per app launch. Module scope (not component state) so React Strict Mode's double mount and
// client-side navigation can never trigger a second request.
let launchCheck: Promise<LatestRelease | null> | null = null;
function runLaunchCheckOnce(): Promise<LatestRelease | null> {
  launchCheck ??= checkOnLaunch({
    enabled: getAutoCheckEnabled,
    lastCheckMs: getLastCheckMs,
    now: Date.now,
    fetchLatest: () => fetchLatestRelease(),
    markChecked,
    installed: getInstalledVersion,
  });
  return launchCheck;
}

/**
 * Launch-time update check with a confirmation dialog (ADR-007).
 *
 * - Native apps only (Tauri, Android). The web build and iOS never check.
 * - One request per launch, at most once per 24 hours, and not at all when the user switched it off.
 * - The dialog only appears when a strictly newer version exists; nothing is downloaded until the user accepts.
 */
export function UpdatePrompt() {
  const env = useSyncExternalStore(subscribeNever, getEnv, getServerEnv);
  const eligible = env !== null && env.kind !== "web" && env.os !== "ios";
  if (!eligible) return null;
  return <PromptInner os={env.os} />;
}

function PromptInner({ os }: { os: NativeOs | null }) {
  const { locale } = useAppPrefs();
  const [release, setRelease] = useState<LatestRelease | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void runLaunchCheckOnce().then((r) => {
      if (!alive || !r) return;
      setRelease(r);
      setOpen(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!open || !release) return null;
  return <PromptDialog locale={locale} release={release} os={os} onClose={() => setOpen(false)} />;
}

function PromptDialog({
  locale,
  release,
  os,
  onClose,
}: {
  locale: "id" | "en";
  release: LatestRelease;
  os: NativeOs | null;
  onClose: () => void;
}) {
  const c = updateCopy[locale];
  const installer = useUpdateInstaller(release, os);
  const ref = useRef<HTMLDivElement>(null);
  const installed = getInstalledVersion();

  const openRelease = useCallback(() => void openReleaseUrl(release.pageUrl), [release.pageUrl]);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape" && !installer.busy) {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>("button:not([disabled]), [href], pre[tabindex]"));
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === ref.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/60 p-4 sm:items-center" role="presentation">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="upd-dialog-title"
        aria-describedby="upd-dialog-body"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl focus:outline-none dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start gap-3">
          <Download className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden="true" />
          <div>
            <h2 id="upd-dialog-title" className="text-base font-bold text-slate-900 dark:text-slate-50">
              {c.install.dialogTitle(release.versionText)}
            </h2>
            <p id="upd-dialog-body" className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {c.install.dialogBody(installed ? formatVersion(installed) : c.installedUnknown, release.versionText)}
            </p>
          </div>
        </div>

        {release.notes ? (
          <div className="mt-4">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">{c.notesTitle}</h3>
            {/* Plain text on purpose: release notes come from the network and are never rendered as HTML. */}
            <pre
              tabIndex={0}
              className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:bg-slate-800/60 dark:text-slate-200"
            >
              {release.notes}
            </pre>
          </div>
        ) : null}

        <div className="mt-5">
          <InstallControls locale={locale} installer={installer} os={os} onOpenRelease={openRelease} onLater={installer.busy ? undefined : onClose} />
        </div>
      </div>
    </div>
  );
}
