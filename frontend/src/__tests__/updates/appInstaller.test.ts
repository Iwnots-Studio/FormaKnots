import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rt = vi.hoisted(() => ({
  kind: "web" as "web" | "tauri" | "capacitor",
  invoke: vi.fn(),
  bridge: null as null | Record<string, unknown>,
}));

vi.mock("@/lib/platform/runtime", () => ({
  getPlatformKind: () => rt.kind,
  invokeTauriCommand: (cmd: string, args?: unknown) => (rt.kind === "tauri" ? rt.invoke(cmd, args) : null),
  getAndroidBridge: () => rt.bridge,
}));

import {
  getInstallSupport,
  INSTALL_ERROR_CODES,
  resumeAndroidInstall,
  runInstall,
  toInstallErrorCode,
  type InstallProgress,
} from "@/lib/platform/appInstaller";

const APK = "https://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1/app-release.apk";

beforeEach(() => {
  vi.useFakeTimers();
  rt.kind = "web";
  rt.bridge = null;
  rt.invoke = vi.fn();
});
afterEach(() => vi.useRealTimers());

describe("toInstallErrorCode", () => {
  it("passes known codes and collapses everything else to failed", () => {
    for (const c of INSTALL_ERROR_CODES) expect(toInstallErrorCode(c)).toBe(c);
    expect(toInstallErrorCode(new Error("signature"))).toBe("signature");
    for (const bad of ["", "boom", "SIGNATURE", null, undefined, 42, {}]) expect(toInstallErrorCode(bad)).toBe("failed");
  });
});

describe("getInstallSupport", () => {
  it("web: never supported", async () => {
    expect(await getInstallSupport()).toEqual({ supported: false, reason: "unsupported" });
  });
  it("tauri: follows the native answer and maps its reason", async () => {
    rt.kind = "tauri";
    rt.invoke = vi.fn(async () => ({ supported: true, reason: null }));
    expect(await getInstallSupport()).toEqual({ supported: true, reason: null });
    rt.invoke = vi.fn(async () => ({ supported: false, reason: "not_configured" }));
    expect(await getInstallSupport()).toEqual({ supported: false, reason: "not_configured" });
    rt.invoke = vi.fn(async () => ({ supported: false, reason: "weird" }));
    expect(await getInstallSupport()).toEqual({ supported: false, reason: "failed" });
    rt.invoke = vi.fn(async () => {
      throw new Error("no command");
    });
    expect(await getInstallSupport()).toEqual({ supported: false, reason: "unsupported" });
  });
  it("android: needs the bridge methods (older APKs lack them)", async () => {
    rt.kind = "capacitor";
    expect((await getInstallSupport()).supported).toBe(false);
    rt.bridge = { startApkUpdate: () => true, getApkUpdateStatusJson: () => "{}" };
    expect((await getInstallSupport()).supported).toBe(true);
  });
});

describe("runInstall on Tauri", () => {
  it("passes the agreed version, reports progress, and ends as restarting", async () => {
    rt.kind = "tauri";
    let finish!: () => void;
    const progress = [
      { phase: "checking", downloaded: 0, total: null },
      { phase: "downloading", downloaded: 50, total: 100 },
      { phase: "installing", downloaded: 100, total: 100 },
    ];
    rt.invoke = vi.fn((cmd: string) => {
      if (cmd === "install_app_update") return new Promise<void>((r) => (finish = r));
      return Promise.resolve(progress.shift() ?? null);
    });
    const seen: InstallProgress[] = [];
    const p = runInstall({ version: "0.3.1", apkUrl: null }, (x) => seen.push(x));
    await vi.advanceTimersByTimeAsync(1600);
    finish();
    await vi.advanceTimersByTimeAsync(600);
    expect(await p).toEqual({ kind: "restarting" });
    expect(rt.invoke).toHaveBeenCalledWith("install_app_update", { expectedVersion: "0.3.1" });
    expect(seen[0]).toEqual({ phase: "preparing", downloaded: 0, total: null });
    expect(seen.some((x) => x.phase === "downloading" && x.downloaded === 50 && x.total === 100)).toBe(true);
  });

  it("maps a native rejection to its error code", async () => {
    rt.kind = "tauri";
    rt.invoke = vi.fn((cmd: string) => (cmd === "install_app_update" ? Promise.reject("signature") : Promise.resolve(null)));
    const p = runInstall({ version: "0.3.1", apkUrl: null }, () => undefined);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toEqual({ kind: "error", code: "signature" });
  });

  it("an unknown native message becomes failed", async () => {
    rt.kind = "tauri";
    rt.invoke = vi.fn((cmd: string) => (cmd === "install_app_update" ? Promise.reject(new Error("panic: secret path C:\\Users\\x")) : Promise.resolve(null)));
    const p = runInstall({ version: "0.3.1", apkUrl: null }, () => undefined);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toEqual({ kind: "error", code: "failed" });
  });

  it("a failing progress poll does not decide the outcome", async () => {
    rt.kind = "tauri";
    let finish!: () => void;
    rt.invoke = vi.fn((cmd: string) => (cmd === "install_app_update" ? new Promise<void>((r) => (finish = r)) : Promise.reject(new Error("poll failed"))));
    const p = runInstall({ version: "0.3.1", apkUrl: null }, () => undefined);
    await vi.advanceTimersByTimeAsync(1200);
    finish();
    await vi.advanceTimersByTimeAsync(600);
    expect(await p).toEqual({ kind: "restarting" });
  });

  it("aborting stops polling and reports cancelled", async () => {
    rt.kind = "tauri";
    rt.invoke = vi.fn((cmd: string) => (cmd === "install_app_update" ? new Promise<void>(() => undefined) : Promise.resolve(null)));
    const ctrl = new AbortController();
    const p = runInstall({ version: "0.3.1", apkUrl: null }, () => undefined, ctrl.signal);
    await vi.advanceTimersByTimeAsync(700);
    ctrl.abort();
    await vi.advanceTimersByTimeAsync(700);
    expect(await p).toEqual({ kind: "cancelled" });
  });
});

describe("runInstall on Android", () => {
  const status = (o: object) => JSON.stringify({ downloaded: 0, total: 0, error: null, ...o });

  it("needs an APK url and the bridge", async () => {
    rt.kind = "capacitor";
    expect(await runInstall({ version: "0.3.1", apkUrl: null }, () => undefined)).toEqual({ kind: "error", code: "rejected" });
    rt.bridge = {};
    expect(await runInstall({ version: "0.3.1", apkUrl: APK }, () => undefined)).toEqual({ kind: "error", code: "unsupported" });
  });

  it("reports progress then installer_opened", async () => {
    rt.kind = "capacitor";
    const seq = [status({ phase: "downloading", downloaded: 10, total: 100 }), status({ phase: "verifying", downloaded: 100, total: 100 }), status({ phase: "installing" })];
    rt.bridge = { startApkUpdate: vi.fn(() => true), getApkUpdateStatusJson: vi.fn(() => seq.shift() ?? seq[0]) };
    const seen: InstallProgress[] = [];
    const p = runInstall({ version: "0.3.1", apkUrl: APK }, (x) => seen.push(x));
    await vi.advanceTimersByTimeAsync(2000);
    expect(await p).toEqual({ kind: "installer_opened" });
    expect(rt.bridge.startApkUpdate).toHaveBeenCalledWith(APK);
    expect(seen.map((s) => s.phase)).toEqual(expect.arrayContaining(["preparing", "downloading", "verifying"]));
  });

  it("surfaces needs_permission and error codes from the native status", async () => {
    rt.kind = "capacitor";
    rt.bridge = { startApkUpdate: () => true, getApkUpdateStatusJson: () => status({ phase: "needs_permission" }) };
    let p = runInstall({ version: "0.3.1", apkUrl: APK }, () => undefined);
    await vi.advanceTimersByTimeAsync(600);
    expect(await p).toEqual({ kind: "needs_permission" });

    rt.bridge = { startApkUpdate: () => true, getApkUpdateStatusJson: () => status({ phase: "error", error: "checksum" }) };
    p = runInstall({ version: "0.3.1", apkUrl: APK }, () => undefined);
    await vi.advanceTimersByTimeAsync(600);
    expect(await p).toEqual({ kind: "error", code: "checksum" });
  });

  it("start refused by the native side: uses its error, else rejected", async () => {
    rt.kind = "capacitor";
    rt.bridge = { startApkUpdate: () => false, getApkUpdateStatusJson: () => status({ phase: "idle", error: "busy" }) };
    expect(await runInstall({ version: "0.3.1", apkUrl: APK }, () => undefined)).toEqual({ kind: "error", code: "busy" });
    rt.bridge = { startApkUpdate: () => false, getApkUpdateStatusJson: () => "not json" };
    expect(await runInstall({ version: "0.3.1", apkUrl: APK }, () => undefined)).toEqual({ kind: "error", code: "rejected" });
  });

  it("gives up after the 30 minute deadline instead of polling forever", async () => {
    rt.kind = "capacitor";
    rt.bridge = { startApkUpdate: () => true, getApkUpdateStatusJson: () => status({ phase: "downloading", downloaded: 1, total: 100 }) };
    const p = runInstall({ version: "0.3.1", apkUrl: APK }, () => undefined);
    await vi.advanceTimersByTimeAsync(31 * 60_000);
    expect(await p).toEqual({ kind: "error", code: "network" });
  });
});

describe("resumeAndroidInstall", () => {
  it("does not read the stale needs_permission state right after resuming", async () => {
    rt.kind = "capacitor";
    let resumed = false;
    rt.bridge = {
      installDownloadedApk: () => {
        // The native side flips the phase a little after the call returns.
        setTimeout(() => (resumed = true), 300);
        return true;
      },
      getApkUpdateStatusJson: () => JSON.stringify({ phase: resumed ? "installing" : "needs_permission", downloaded: 0, total: 0, error: null }),
    };
    const p = resumeAndroidInstall(() => undefined);
    await vi.advanceTimersByTimeAsync(1500);
    expect(await p).toEqual({ kind: "installer_opened" });
  });
  it("fails cleanly without the bridge or when the native side refuses", async () => {
    rt.kind = "capacitor";
    expect(await resumeAndroidInstall(() => undefined)).toEqual({ kind: "error", code: "unsupported" });
    rt.bridge = { installDownloadedApk: () => false };
    expect(await resumeAndroidInstall(() => undefined)).toEqual({ kind: "error", code: "failed" });
  });
});
