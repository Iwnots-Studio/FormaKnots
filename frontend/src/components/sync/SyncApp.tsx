"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, ClipboardPaste, Copy, Link2, Loader2, RefreshCw, ScanLine, ShieldCheck, X } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { acquireCamera, stopCamera } from "@/lib/sync/camera";
import { getPlatformKind } from "@/lib/platform/runtime";
import { syncCopy } from "@/lib/sync/copy";
import { randomBytes } from "@/lib/vault/crypto/bytes";
import { availableDomains, runPairedSync, secureLink, type SecuredLink } from "@/lib/sync/session";
import { deriveSalt, SECRET_BYTES } from "@/lib/sync/pairingKeys";
import { decodeAnswer, decodeOffer, encodeAnswer, encodeOffer } from "@/lib/sync/signaling";
import { createHost, createJoiner, isWebRtcAvailable, type PeerHandle } from "@/lib/sync/webrtc";
import { SyncError, type SyncDomain, type SyncReport } from "@/lib/sync/types";
import { CameraPicker } from "./CameraPicker";
import { QrCode } from "./QrCode";
import { QrScanner } from "./QrScanner";
import { SyncReportView } from "./SyncReportView";
import { SyncScope } from "./SyncScope";

type Stage =
  | "choose"
  | "preparing"
  | "hostOffer" // host shows code 1 and waits for the reply code
  | "joinScan" // joiner scans code 1
  | "joinAnswer" // joiner shows code 2
  | "connecting"
  | "confirm"
  | "syncing"
  | "done";

const HOST_SCAN_PREFIXES = ["FK6.", "FK2."] as const; // the host reads the reply code
const JOIN_SCAN_PREFIXES = ["FK5.", "FK1."] as const; // the joiner reads the first code

const BTN = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const PRIMARY = `${BTN} bg-blue-600 text-white hover:bg-blue-700 focus-visible:outline-blue-600`;
const SECONDARY = `${BTN} border border-slate-300 text-slate-800 hover:bg-slate-50 focus-visible:outline-blue-600 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800`;
const CARD = "rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900";

export function SyncApp() {
  const { locale } = useAppPrefs();
  const c = syncCopy[locale];
  // Same on server and first client render (no vault); the real list is read after mount to avoid a hydration mismatch.
  const [available, setAvailable] = useState<SyncDomain[]>(["reminders", "settings", "history"]);
  const [selected, setSelected] = useState<SyncDomain[]>(["reminders", "settings"]);
  const [phoneLike, setPhoneLike] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      const list = availableDomains();
      setAvailable(list);
      setSelected(list.filter((d) => d !== "history"));
      setPhoneLike(getPlatformKind() === "capacitor" || (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches));
    });
  }, []);
  const [stage, setStage] = useState<Stage>("choose");
  const [role, setRole] = useState<"host" | "joiner" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [check, setCheck] = useState("");
  const [paste, setPaste] = useState("");
  const [scanning, setScanning] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraAsked, setCameraAsked] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [progress, setProgress] = useState("");
  const [report, setReport] = useState<SyncReport | null>(null);

  const peerRef = useRef<PeerHandle | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const secretRef = useRef<Uint8Array | null>(null);
  const saltRef = useRef<Uint8Array | null>(null);
  const acceptRef = useRef<((sdp: string) => Promise<void>) | null>(null);
  const linkRef = useRef<SecuredLink | null>(null);
  const runRef = useRef(0); // invalidates callbacks from a cancelled attempt

  const teardown = useCallback(() => {
    runRef.current += 1;
    try { linkRef.current?.transport.close(); } catch { /* ignore */ }
    peerRef.current?.close();
    stopCamera(streamRef.current);
    peerRef.current = null;
    streamRef.current = null;
    secretRef.current = null;
    saltRef.current = null;
    acceptRef.current = null;
    linkRef.current = null;
  }, []);

  useEffect(() => teardown, [teardown]);

  const reset = useCallback(() => {
    teardown();
    setStage("choose");
    setRole(null);
    setCode("");
    setCheck("");
    setPaste("");
    setScanning(false);
    setStream(null);
    setCameraAsked(false);
    setCameraBusy(false);
    setProgress("");
    setReport(null);
  }, [teardown]);

  const fail = useCallback(
    (e: unknown) => {
      teardown();
      const k = e instanceof SyncError ? e.code : "generic";
      setError(k === "expired" ? c.errors.expired : k === "closed" ? c.errors.connect : k === "integrity" ? c.errors.integrity : k === "protocol" ? c.errors.protocol : k === "version" ? c.errors.version : c.errors.generic);
      setStage("choose");
      setRole(null);
      setScanning(false);
      setStream(null);
      setCameraAsked(false);
      setCameraBusy(false);
    },
    [c, teardown]
  );

  const connected = useCallback(
    async (raw: Parameters<typeof secureLink>[0], r: "host" | "joiner", attempt: number) => {
      if (!secretRef.current || !saltRef.current) return;
      const link = await secureLink(raw, secretRef.current, saltRef.current, r);
      if (attempt !== runRef.current) return link.transport.close();
      linkRef.current = link;
      setCheck(link.code);
      setScanning(false);
      setStage("confirm");
    },
    []
  );

  /** Turns the camera on (or switches device) and starts scanning. Never called without a user action or a phone joiner. */
  const enableCamera = async (deviceId?: string) => {
    const attempt = runRef.current;
    setCameraBusy(true);
    setCameraAsked(true);
    const cam = await acquireCamera(deviceId);
    if (attempt !== runRef.current) return stopCamera(cam);
    setCameraBusy(false);
    if (!cam) return; // denied or unavailable: the text code still works (and a failed switch keeps the old stream)
    stopCamera(streamRef.current);
    streamRef.current = cam;
    setStream(cam);
    setScanning(true);
  };

  const begin = async (r: "host" | "joiner") => {
    setError(null);
    if (!isWebRtcAvailable()) return setError(c.errors.webrtc);
    if (selected.length === 0) return setError(c.errors.noScope);
    const attempt = ++runRef.current;
    setRole(r);
    setStage("preparing");
    try {
      if (r === "joiner") {
        setStage("joinScan");
        if (phoneLike) void enableCamera(); // phones scan by default; laptops start with the paste box and a camera button
        return;
      }
      const secret = randomBytes(SECRET_BYTES);
      const salt = await deriveSalt(secret);
      const host = await createHost(secret);
      const offer = await encodeOffer(host.offerSdp, secret);
      if (attempt !== runRef.current) return host.peer.close();
      secretRef.current = secret;
      saltRef.current = salt;
      peerRef.current = host.peer;
      acceptRef.current = host.acceptAnswer;
      setCode(offer);
      setStage("hostOffer");
      host.peer.opened.then((raw) => connected(raw, "host", attempt)).catch((e) => attempt === runRef.current && fail(e));
    } catch (e) {
      fail(e);
    }
  };

  /** Joiner received code 1 (scanned or pasted). */
  const onOffer = async (text: string) => {
    const attempt = runRef.current;
    try {
      setScanning(false);
      setStage("preparing");
      const offer = await decodeOffer(text);
      secretRef.current = offer.secret;
      saltRef.current = offer.salt;
      // A v0.3.0 host (FK1 code) can only read the original reply format, so answer it the old way.
      const joiner = await createJoiner(offer.sdp, offer.legacy ? null : offer.secret);
      if (attempt !== runRef.current) return joiner.peer.close();
      peerRef.current = joiner.peer;
      setCode(await encodeAnswer(joiner.answerSdp, offer.secret, { legacy: offer.legacy }));
      setStage("joinAnswer");
      joiner.peer.opened.then((raw) => connected(raw, "joiner", attempt)).catch((e) => attempt === runRef.current && fail(e));
    } catch (e) {
      fail(e);
    }
  };

  /** Host received code 2 (scanned or pasted). */
  const onReply = async (text: string) => {
    const attempt = runRef.current;
    try {
      if (!secretRef.current || !acceptRef.current) return;
      const sdp = await decodeAnswer(text, secretRef.current);
      setScanning(false);
      setStage("connecting");
      await acceptRef.current(sdp);
      if (attempt !== runRef.current) return;
    } catch (e) {
      fail(e);
    }
  };

  const onCodeText = (text: string) => void (role === "host" ? onReply(text) : onOffer(text));

  const start = async () => {
    const link = linkRef.current;
    if (!link) return;
    const attempt = runRef.current;
    setStage("syncing");
    try {
      const res = await runPairedSync(link.transport, selected, (p) => {
        if (attempt === runRef.current) setProgress(`${c.domain[p.domain].label}: ${p.done}/${p.total}`);
      });
      if (attempt !== runRef.current) return;
      stopCamera(streamRef.current);
      streamRef.current = null;
      setStream(null);
      link.transport.close();
      setReport(res);
      setStage("done");
    } catch (e) {
      fail(e);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable: the text stays selectable */
    }
  };

  const regenerate = () => {
    teardown();
    setCode("");
    setPaste("");
    setScanning(false);
    setStream(null);
    setCameraAsked(false);
    void begin("host");
  };

  const busy = stage === "preparing" || stage === "connecting" || stage === "syncing";
  const showCodeInput = (stage === "hostOffer" && role === "host") || stage === "joinScan";

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8 sm:px-6">
      <header className={CARD}>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          <Link2 className="h-6 w-6 text-blue-600" aria-hidden="true" />
          {c.title}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{c.lead}</p>
        <p className="mt-3 flex items-start gap-1.5 text-sm text-slate-700 dark:text-slate-300">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          {c.privacy}
        </p>
      </header>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      {stage === "choose" ? (
        <>
          <SyncScope locale={locale} available={available} selected={selected} onChange={setSelected} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={CARD}>
              <button type="button" className={`${phoneLike ? SECONDARY : PRIMARY} w-full`} onClick={() => void begin("host")}>
                <ScanLine className="h-4 w-4" aria-hidden="true" />
                {c.hostBtn}
              </button>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{c.hostHint}</p>
              {!phoneLike ? <p className="mt-1 text-xs font-semibold text-blue-700 dark:text-blue-300">{c.recommendedPc}</p> : null}
            </div>
            <div className={CARD}>
              <button type="button" className={`${phoneLike ? PRIMARY : SECONDARY} w-full`} onClick={() => void begin("joiner")}>
                <Camera className="h-4 w-4" aria-hidden="true" />
                {c.joinBtn}
              </button>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{c.joinHint}</p>
              {phoneLike ? <p className="mt-1 text-xs font-semibold text-blue-700 dark:text-blue-300">{c.recommendedPhone}</p> : null}
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.limits}</p>
        </>
      ) : null}

      {busy ? (
        <p role="status" className={`${CARD} flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300`}>
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {stage === "syncing" ? progress || c.syncing : stage === "connecting" ? c.waiting : c.preparing}
        </p>
      ) : null}

      {(stage === "hostOffer" || stage === "joinAnswer") && code ? (
        <section className={`${CARD} space-y-3`}>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">{stage === "hostOffer" ? c.step1Title : c.step2Title}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{stage === "hostOffer" ? c.step1Body : c.step2Body}</p>
          <QrCode value={code} label={stage === "hostOffer" ? c.step1Title : c.step2Title} />
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            {c.codeLabel}
            <textarea readOnly value={code} rows={3} onFocus={(e) => e.currentTarget.select()} className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 p-2 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200" />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={SECONDARY} onClick={() => void copy()}>
              {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? c.copied : c.copy}
            </button>
            {stage === "hostOffer" ? (
              <button type="button" className={SECONDARY} onClick={regenerate}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {c.regenerate}
              </button>
            ) : null}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.expiresNote}</p>
          {stage === "joinAnswer" ? (
            <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {c.waiting}
            </p>
          ) : null}
        </section>
      ) : null}

      {showCodeInput ? (
        <section className={`${CARD} space-y-3`}>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">{stage === "joinScan" ? c.joinBtn : c.step2Title}</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">{stage === "joinScan" ? c.joinStartHint : c.hostReplyHint}</p>
          {stream ? (
            <>
              <p className="text-xs text-slate-600 dark:text-slate-400">{c.cameraNote}</p>
              {scanning ? (
                <QrScanner stream={stream} prefixes={role === "host" ? HOST_SCAN_PREFIXES : JOIN_SCAN_PREFIXES} onCode={onCodeText} label={c.scan} />
              ) : null}
              <CameraPicker stream={stream} label={c.cameraPick} disabled={cameraBusy} onPick={(id) => void enableCamera(id)} />
              <button type="button" className={SECONDARY} onClick={() => setScanning((v) => !v)}>
                <Camera className="h-4 w-4" aria-hidden="true" />
                {scanning ? c.stopScan : c.scan}
              </button>
            </>
          ) : (
            <>
              <button type="button" className={SECONDARY} onClick={() => void enableCamera()} disabled={cameraBusy}>
                {cameraBusy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Camera className="h-4 w-4" aria-hidden="true" />}
                {c.startCamera}
              </button>
              {cameraAsked && !cameraBusy ? (
                <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">
                  {c.cameraDenied}
                </p>
              ) : null}
            </>
          )}
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            {c.pasteLabel}
            <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={3} placeholder={c.pastePlaceholder} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          </label>
          <button type="button" className={PRIMARY} disabled={paste.trim().length === 0} onClick={() => onCodeText(paste)}>
            <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
            {c.pasteSubmit}
          </button>
        </section>
      ) : null}

      {stage === "confirm" ? (
        <section className={`${CARD} space-y-3`} aria-live="polite">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">{c.confirmTitle}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{c.confirmBody}</p>
          <p className="text-center font-mono text-4xl font-bold tracking-[0.3em] text-slate-900 dark:text-slate-50" aria-label={check.split("").join(" ")}>
            {check}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={`${BTN} bg-orange-600 text-white hover:bg-orange-700 focus-visible:outline-orange-600`} onClick={() => void start()}>
              <Check className="h-4 w-4" aria-hidden="true" />
              {c.confirmStart}
            </button>
            <button type="button" className={SECONDARY} onClick={reset}>
              <X className="h-4 w-4" aria-hidden="true" />
              {c.cancel}
            </button>
          </div>
        </section>
      ) : null}

      {stage === "done" && report ? <SyncReportView locale={locale} report={report} onDone={reset} /> : null}

      {stage !== "choose" && stage !== "done" && stage !== "confirm" ? (
        <button type="button" className={SECONDARY} onClick={reset} disabled={stage === "syncing"}>
          <X className="h-4 w-4" aria-hidden="true" />
          {c.cancel}
        </button>
      ) : null}
    </div>
  );
}
