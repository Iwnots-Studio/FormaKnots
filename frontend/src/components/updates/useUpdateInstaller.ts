"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getInstallSupport,
  resumeAndroidInstall,
  runInstall,
  type InstallErrorCode,
  type InstallOutcome,
  type InstallPhase,
  type InstallSupport,
} from "@/lib/platform/appInstaller";
import type { NativeOs } from "@/lib/platform/nativeOs";
import type { LatestRelease } from "@/lib/updates/githubReleases";

export type InstallUiState =
  | { kind: "idle" }
  | { kind: "running"; phase: InstallPhase; downloaded: number; total: number | null }
  | { kind: "restarting" }
  | { kind: "installer_opened" }
  | { kind: "needs_permission" }
  | { kind: "error"; code: InstallErrorCode };

const APK_NAME = "app-release.apk";

function fromOutcome(o: InstallOutcome): InstallUiState | null {
  switch (o.kind) {
    case "restarting":
      return { kind: "restarting" };
    case "installer_opened":
      return { kind: "installer_opened" };
    case "needs_permission":
      return { kind: "needs_permission" };
    case "error":
      return { kind: "error", code: o.code };
    case "cancelled":
      return null;
  }
}

/** Drives "download and install this release" for the confirmation dialog and the Updates page. */
export function useUpdateInstaller(release: LatestRelease | null, os: NativeOs | null) {
  const [support, setSupport] = useState<InstallSupport | null>(null);
  const [state, setState] = useState<InstallUiState>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!release) return;
    let alive = true;
    void getInstallSupport().then((s) => {
      if (alive) setSupport(s);
    });
    return () => {
      alive = false;
    };
  }, [release]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const begin = useCallback(async (job: (signal: AbortSignal) => Promise<InstallOutcome>) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setState({ kind: "running", phase: "preparing", downloaded: 0, total: null });
    const outcome = await job(ctrl.signal);
    if (ctrl.signal.aborted) return;
    const next = fromOutcome(outcome);
    if (next) setState(next);
  }, []);

  const start = useCallback(async () => {
    if (!release || support?.supported !== true) return;
    if (state.kind === "running" || state.kind === "restarting") return;
    const apkUrl = os === "android" ? (release.assets.find((a) => a.name === APK_NAME)?.url ?? null) : null;
    if (os === "android" && !apkUrl) {
      setState({ kind: "error", code: "rejected" });
      return;
    }
    await begin((signal) =>
      runInstall(
        { version: release.versionText, apkUrl },
        (p) => setState((cur) => (cur.kind === "running" || cur.kind === "idle" ? { kind: "running", ...p } : cur)),
        signal
      )
    );
  }, [begin, os, release, state.kind, support]);

  const resume = useCallback(async () => {
    if (state.kind === "running") return;
    await begin((signal) =>
      resumeAndroidInstall((p) => setState((cur) => (cur.kind === "running" ? { kind: "running", ...p } : cur)), signal)
    );
  }, [begin, state.kind]);

  const reset = useCallback(() => setState({ kind: "idle" }), []);

  return {
    support,
    state,
    canInstall: support?.supported === true,
    busy: state.kind === "running" || state.kind === "restarting",
    start,
    resume,
    reset,
  };
}

export type UpdateInstaller = ReturnType<typeof useUpdateInstaller>;
