"use client";

import { getAndroidBridge, getPlatformKind, invokeTauriCommand } from "./runtime";

/**
 * In-app update install (ADR-007). Windows/macOS/Linux go through the Tauri updater (the Rust side
 * verifies the minisign signature); Android downloads the signed APK, checks its SHA-256 and hands it
 * to the system installer. This file only talks to those native commands; it knows nothing about GitHub.
 */

export const INSTALL_ERROR_CODES = [
  "busy",
  "not_configured",
  "unsupported_install",
  "unsupported",
  "no_update",
  "version_mismatch",
  "network",
  "signature",
  "checksum",
  "checksum_missing",
  "too_large",
  "invalid_apk",
  "wrong_package",
  "not_newer",
  "rejected",
  "failed",
] as const;
export type InstallErrorCode = (typeof INSTALL_ERROR_CODES)[number];

/** Unknown or malformed native errors collapse to "failed" so the UI always has a bilingual message. */
export function toInstallErrorCode(raw: unknown): InstallErrorCode {
  const text = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "";
  return (INSTALL_ERROR_CODES as readonly string[]).includes(text) ? (text as InstallErrorCode) : "failed";
}

export interface InstallSupport {
  supported: boolean;
  reason: InstallErrorCode | null;
}

export type InstallPhase = "preparing" | "downloading" | "verifying" | "installing";
export interface InstallProgress {
  phase: InstallPhase;
  downloaded: number;
  total: number | null;
}

export type InstallOutcome =
  | { kind: "restarting" }
  | { kind: "installer_opened" }
  | { kind: "needs_permission" }
  | { kind: "cancelled" }
  | { kind: "error"; code: InstallErrorCode };

export interface InstallRequest {
  /** `x.y.z` the user agreed to. The native side refuses to install any other version. */
  version: string;
  /** Android only: the `app-release.apk` URL of that release. */
  apkUrl: string | null;
}

const POLL_MS = 500;
const RESUME_SETTLE_MS = 800;
const ANDROID_DEADLINE_MS = 30 * 60_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function getInstallSupport(): Promise<InstallSupport> {
  const no = (reason: InstallErrorCode): InstallSupport => ({ supported: false, reason });
  try {
    const kind = getPlatformKind();
    if (kind === "tauri") {
      const res = await invokeTauriCommand<{ supported?: boolean; reason?: string | null }>("app_update_support");
      if (res?.supported === true) return { supported: true, reason: null };
      return no(res?.reason ? toInstallErrorCode(res.reason) : "unsupported");
    }
    if (kind === "capacitor") {
      const b = getAndroidBridge();
      return b && typeof b.startApkUpdate === "function" && typeof b.getApkUpdateStatusJson === "function"
        ? { supported: true, reason: null }
        : no("unsupported");
    }
  } catch {
    // fall through
  }
  return no("unsupported");
}

interface RustProgress {
  phase?: string;
  downloaded?: number;
  total?: number | null;
  error?: string | null;
}

function fromRust(p: RustProgress | null | undefined): InstallProgress | null {
  if (!p) return null;
  const downloaded = Number.isFinite(p.downloaded) ? Number(p.downloaded) : 0;
  const total = typeof p.total === "number" && p.total > 0 ? p.total : null;
  switch (p.phase) {
    case "checking":
      return { phase: "preparing", downloaded: 0, total: null };
    case "downloading":
      return { phase: "downloading", downloaded, total };
    case "installing":
      return { phase: "installing", downloaded, total };
    default:
      return null;
  }
}

async function installWithTauri(req: InstallRequest, onProgress: (p: InstallProgress) => void, signal?: AbortSignal): Promise<InstallOutcome> {
  const running = invokeTauriCommand<void>("install_app_update", { expectedVersion: req.version });
  if (!running) return { kind: "error", code: "unsupported" };

  // The command only resolves when the install failed or the app is about to restart.
  const box: { outcome: InstallOutcome | null } = { outcome: null };
  void running.then(
    () => {
      box.outcome = { kind: "restarting" };
    },
    (e: unknown) => {
      box.outcome = { kind: "error", code: toInstallErrorCode(e) };
    }
  );

  onProgress({ phase: "preparing", downloaded: 0, total: null });
  while (box.outcome === null) {
    if (signal?.aborted) return { kind: "cancelled" };
    await sleep(POLL_MS);
    if (box.outcome !== null) break;
    try {
      const p = fromRust(await invokeTauriCommand<RustProgress>("app_update_progress"));
      if (p) onProgress(p);
    } catch {
      // a missed poll is harmless; the command result is what decides the outcome
    }
  }
  return box.outcome;
}

interface AndroidStatus {
  phase: string;
  downloaded: number;
  total: number;
  error: string | null;
}

function readAndroidStatus(): AndroidStatus | null {
  try {
    const raw = getAndroidBridge()?.getApkUpdateStatusJson?.();
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<AndroidStatus>;
    return {
      phase: typeof o.phase === "string" ? o.phase : "idle",
      downloaded: Number.isFinite(o.downloaded) ? Number(o.downloaded) : 0,
      total: Number.isFinite(o.total) ? Number(o.total) : 0,
      error: typeof o.error === "string" ? o.error : null,
    };
  } catch {
    return null;
  }
}

async function pollAndroid(onProgress: (p: InstallProgress) => void, signal?: AbortSignal): Promise<InstallOutcome> {
  const deadline = Date.now() + ANDROID_DEADLINE_MS;
  for (;;) {
    if (signal?.aborted) return { kind: "cancelled" };
    const s = readAndroidStatus();
    if (s) {
      if (s.phase === "error") return { kind: "error", code: toInstallErrorCode(s.error) };
      if (s.phase === "needs_permission") return { kind: "needs_permission" };
      if (s.phase === "installing") return { kind: "installer_opened" };
      onProgress({
        phase: s.phase === "verifying" ? "verifying" : s.phase === "downloading" ? "downloading" : "preparing",
        downloaded: s.downloaded,
        total: s.total > 0 ? s.total : null,
      });
    }
    if (Date.now() > deadline) return { kind: "error", code: "network" };
    await sleep(POLL_MS);
  }
}

/** Starts the install for this platform. Never throws; every failure is an `error` outcome. */
export async function runInstall(req: InstallRequest, onProgress: (p: InstallProgress) => void, signal?: AbortSignal): Promise<InstallOutcome> {
  try {
    const kind = getPlatformKind();
    if (kind === "tauri") return await installWithTauri(req, onProgress, signal);
    if (kind === "capacitor") {
      const b = getAndroidBridge();
      if (!b?.startApkUpdate || !req.apkUrl) return { kind: "error", code: req.apkUrl ? "unsupported" : "rejected" };
      if (b.startApkUpdate(req.apkUrl) !== true) {
        // Either busy with a running download, or the native side refused the URL.
        const s = readAndroidStatus();
        return { kind: "error", code: s?.error ? toInstallErrorCode(s.error) : "rejected" };
      }
      onProgress({ phase: "preparing", downloaded: 0, total: null });
      return await pollAndroid(onProgress, signal);
    }
  } catch (e) {
    return { kind: "error", code: toInstallErrorCode(e) };
  }
  return { kind: "error", code: "unsupported" };
}

/** Android: re-opens the installer for the already verified APK (after "install unknown apps" was allowed). */
export async function resumeAndroidInstall(onProgress: (p: InstallProgress) => void, signal?: AbortSignal): Promise<InstallOutcome> {
  try {
    const b = getAndroidBridge();
    if (!b?.installDownloadedApk) return { kind: "error", code: "unsupported" };
    if (b.installDownloadedApk() !== true) return { kind: "error", code: "failed" };
    // The native side re-checks the permission on the UI thread; give it a moment so the poll below
    // does not read the stale "needs_permission" state from before the user came back.
    await sleep(RESUME_SETTLE_MS);
    return await pollAndroid(onProgress, signal);
  } catch (e) {
    return { kind: "error", code: toInstallErrorCode(e) };
  }
}
