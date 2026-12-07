"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AlertTriangle, CheckCircle2, Download, ExternalLink, FileCheck2, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { getNativeOs, type NativeOs } from "@/lib/platform/nativeOs";
import { openReleaseUrl } from "@/lib/platform/openExternal";
import { getPlatformKind, type PlatformKind } from "@/lib/platform/runtime";
import { findChecksumsAsset, formatBytes, pickPrimaryAsset } from "@/lib/updates/assets";
import { RELEASES_PAGE_URL } from "@/lib/updates/constants";
import { updateCopy, type UpdateLocale } from "@/lib/updates/copy";
import { fetchLatestRelease, UpdateCheckError, type LatestRelease, type UpdateErrorCode } from "@/lib/updates/githubReleases";
import { classifyUpdate, formatVersion, getInstalledVersion } from "@/lib/updates/version";
import { AutoCheckToggle } from "./AutoCheckToggle";
import { InstallControls } from "./InstallControls";
import { useUpdateInstaller } from "./useUpdateInstaller";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const BTN = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const PRIMARY = `${BTN} bg-blue-600 text-white hover:bg-blue-700`;
const SECONDARY = `${BTN} border border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800`;
const CARD = "rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900";

type Phase = "idle" | "checking" | "done" | "error";
type Env = { kind: PlatformKind; os: NativeOs | null };

// The runtime never changes while the app is open, so one cached snapshot is correct and stable.
let envCache: Env | null = null;
const subscribeNever = () => () => undefined;
const getEnvSnapshot = (): Env => (envCache ??= { kind: getPlatformKind(), os: getNativeOs() });
const getServerEnvSnapshot = (): Env | null => null;

export function UpdateApp() {
  const { locale } = useAppPrefs();
  const c = updateCopy[locale];

  // Platform is only known on the client: null on the server and during hydration, the real value afterwards.
  const env = useSyncExternalStore(subscribeNever, getEnvSnapshot, getServerEnvSnapshot);

  const installed = getInstalledVersion();
  const [phase, setPhase] = useState<Phase>("idle");
  const [release, setRelease] = useState<LatestRelease | null>(null);
  const [errorCode, setErrorCode] = useState<UpdateErrorCode | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const check = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase("checking");
    setErrorCode(null);
    setOpenFailed(false);
    try {
      const r = await fetchLatestRelease({ signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setRelease(r);
      setPhase("done");
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setErrorCode(e instanceof UpdateCheckError ? e.code : "offline");
      setPhase("error");
    }
  }, []);

  const open = useCallback(async (url: string) => {
    setOpenFailed(false);
    const ok = await openReleaseUrl(url);
    if (!ok) setOpenFailed(true);
  }, []);

  const installedText = installed ? formatVersion(installed) : c.installedUnknown;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{c.title}</h1>
      <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">{c.lead}</p>

      <section className={`${CARD} mt-6 flex gap-3`} aria-labelledby="upd-privacy">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
        <div>
          <h2 id="upd-privacy" className="text-sm font-bold text-slate-900 dark:text-slate-50">
            {c.privacyTitle}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{c.privacy}</p>
        </div>
      </section>

      {env === null ? null : env.kind === "web" ? (
        <section className={`${CARD} mt-4`}>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">{c.webTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{c.web}</p>
        </section>
      ) : env.os === "ios" ? (
        <section className={`${CARD} mt-4`}>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">{c.iosTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{c.ios}</p>
        </section>
      ) : (
        <>
          <section className={`${CARD} mt-4`} aria-labelledby="upd-versions">
            <h2 id="upd-versions" className="sr-only">
              {c.title}
            </h2>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{c.installed}</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-50">{installedText}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{c.latest}</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-50">
                  {release ? release.versionText : "—"}
                </dd>
              </div>
            </dl>

            <div className="mt-5">
              <button type="button" className={PRIMARY} onClick={check} disabled={phase === "checking"}>
                {phase === "checking" ? (
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                {phase === "checking" ? c.checking : release || phase === "error" ? c.recheck : c.checkBtn}
              </button>
            </div>
          </section>

          <AutoCheckToggle />

          {phase === "error" && errorCode ? (
            <div role="alert" className="mt-4 flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p>{c.errors[errorCode]}</p>
                <p className="mt-1 opacity-80">{c.errorHint}</p>
                {errorCode === "bad_response" || errorCode === "offline" ? (
                  <button type="button" className={`${SECONDARY} mt-3`} onClick={() => void open(RELEASES_PAGE_URL)}>
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    {c.releasePageBtn}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          <div aria-live="polite">
            {phase === "done" && release ? (
              <ResultCard
                c={c}
                locale={locale}
                release={release}
                installedText={installedText}
                os={env.os}
                onOpen={open}
                status={classifyUpdate(installed, release.version)}
              />
            ) : null}
          </div>

          {openFailed ? (
            <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              {c.openFailed}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

function ResultCard({
  c,
  locale,
  release: r,
  installedText: it,
  os,
  onOpen,
  status,
}: {
  c: (typeof updateCopy)[UpdateLocale];
  locale: UpdateLocale;
  release: LatestRelease;
  installedText: string;
  os: NativeOs | null;
  onOpen: (url: string) => Promise<void>;
  status: ReturnType<typeof classifyUpdate>;
}) {
  const asset = pickPrimaryAsset(r.assets, os);
  const sums = findChecksumsAsset(r.assets);
  const showInstall = status === "update-available" || status === "unknown";
  // Only a strictly newer release is installed from the app; "unknown" (installed version unreadable) stays manual.
  const installer = useUpdateInstaller(status === "update-available" ? r : null, os);
  const ic = c.install;
  const message =
    status === "update-available"
      ? c.available(r.versionText)
      : status === "up-to-date"
        ? c.upToDate(r.versionText)
        : status === "ahead"
          ? c.ahead(it, r.versionText)
          : c.unknownInstalled;
  const date = r.publishedAt ? new Date(r.publishedAt).toLocaleDateString(locale === "id" ? "id-ID" : "en-US", { dateStyle: "medium" }) : null;
  const steps = os && os !== "ios" ? c.steps[os] : [];

  return (
    <section className={`${CARD} mt-4`} aria-labelledby="upd-result">
      <div className="flex items-start gap-3">
        {status === "update-available" || status === "unknown" ? (
          <Download className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
        )}
        <div>
          <h2 id="upd-result" className="text-base font-bold text-slate-900 dark:text-slate-50">
            {message}
          </h2>
          {date ? <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{c.publishedOn(date)}</p> : null}
        </div>
      </div>

      {showInstall ? (
        <>
          <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <p className="font-semibold text-slate-900 dark:text-slate-50">{c.backupTitle}</p>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{c.backup}</p>
          </div>

          {status === "update-available" ? (
            <div className="mt-4">
              {installer.canInstall || installer.state.kind !== "idle" ? (
                <InstallControls locale={locale} installer={installer} os={os} onOpenRelease={() => void onOpen(r.pageUrl)} />
              ) : installer.support ? (
                <p className="text-sm text-slate-600 dark:text-slate-400">{ic.errors[installer.support.reason ?? "unsupported"]}</p>
              ) : null}
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-3">
            {asset ? (
              <button type="button" className={PRIMARY} onClick={() => void onOpen(asset.url)}>
                <Download className="h-4 w-4" aria-hidden="true" />
                {c.downloadBtn(asset.name, formatBytes(asset.size))}
              </button>
            ) : null}
            <button type="button" className={asset ? SECONDARY : PRIMARY} onClick={() => void onOpen(r.pageUrl)}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {c.releasePageBtn}
            </button>
            {sums ? (
              <button type="button" className={SECONDARY} onClick={() => void onOpen(sums.url)}>
                <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                {c.checksumsBtn}
              </button>
            ) : null}
          </div>
          {!asset ? <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{c.noInstaller}</p> : null}

          {steps.length > 0 ? (
            <div className="mt-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">{c.stepsTitle}</h3>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
                {steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
          ) : null}
        </>
      ) : (
        <div className="mt-4">
          <button type="button" className={SECONDARY} onClick={() => void onOpen(r.pageUrl)}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {c.releasePageBtn}
          </button>
        </div>
      )}

      {r.notes ? (
        <div className="mt-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">{c.notesTitle}</h3>
          {/* Plain text on purpose: release notes come from the network and are never rendered as HTML. */}
          <pre
            tabIndex={0}
            className={`mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200 ${FOCUS}`}
          >
            {r.notes}
          </pre>
        </div>
      ) : null}
    </section>
  );
}
