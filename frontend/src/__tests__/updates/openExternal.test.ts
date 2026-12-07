import { afterEach, describe, expect, it, vi } from "vitest";
import { isAllowedReleaseUrl, openReleaseUrl } from "@/lib/platform/openExternal";

const ROOT = "https://github.com/Iwnots-Studio/FormaKnots/releases";

describe("isAllowedReleaseUrl", () => {
  it("accepts the releases page, tag pages and release downloads", () => {
    for (const u of [ROOT, `${ROOT}/`, `${ROOT}/tag/v0.3.0`, `${ROOT}/download/v0.3.0/app-release.apk`]) expect(isAllowedReleaseUrl(u), u).toBe(true);
  });
  it("rejects look-alikes, other schemes, query/fragment, traversal and userinfo", () => {
    for (const u of [
      "",
      "not a url",
      "http://github.com/Iwnots-Studio/FormaKnots/releases",
      "https://github.com/Iwnots-Studio/FormaKnots",
      "https://github.com/Iwnots-Studio/FormaKnots/releases-evil",
      "https://github.com/Iwnots-Studio/FormaKnotsX/releases",
      "https://github.com/iwnots-studio/formaknots/releases",
      "https://github.com.evil.com/Iwnots-Studio/FormaKnots/releases",
      "https://github.com@evil.com/Iwnots-Studio/FormaKnots/releases",
      "https://user:pw@github.com/Iwnots-Studio/FormaKnots/releases",
      "https://github.com:8443/Iwnots-Studio/FormaKnots/releases",
      `${ROOT}?x=1`,
      `${ROOT}#frag`,
      `${ROOT}/../../evil/repo`,
      `${ROOT}/%2e%2e/%2e%2e/evil/repo`,
      "javascript:alert(1)",
      "file:///etc/passwd",
      "https://api.github.com/repos/Iwnots-Studio/FormaKnots/releases/latest",
    ]) {
      expect(isAllowedReleaseUrl(u), u).toBe(false);
    }
  });
});

describe("openReleaseUrl", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("refuses a disallowed URL without touching any native bridge", async () => {
    const invoke = vi.fn();
    vi.stubGlobal("window", { __TAURI_INTERNALS__: { invoke } });
    expect(await openReleaseUrl("https://evil.example/x")).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("uses the Tauri command on desktop", async () => {
    const invoke = vi.fn(async () => undefined);
    vi.stubGlobal("window", { __TAURI_INTERNALS__: { invoke } });
    expect(await openReleaseUrl(ROOT)).toBe(true);
    expect(invoke).toHaveBeenCalledWith("open_release_url", { url: ROOT });
  });

  it("reports failure when the Tauri command rejects", async () => {
    const invoke = vi.fn(async () => {
      throw new Error("launcher missing");
    });
    vi.stubGlobal("window", { __TAURI_INTERNALS__: { invoke } });
    expect(await openReleaseUrl(ROOT)).toBe(false);
  });

  it("uses the Android bridge on Capacitor and trusts only a true result", async () => {
    const openExternalUrl = vi.fn(() => true);
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true }, FormaKnotAndroid: { openExternalUrl } });
    expect(await openReleaseUrl(ROOT)).toBe(true);
    expect(openExternalUrl).toHaveBeenCalledWith(ROOT);

    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true }, FormaKnotAndroid: { openExternalUrl: () => false } });
    expect(await openReleaseUrl(ROOT)).toBe(false);
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true } });
    expect(await openReleaseUrl(ROOT)).toBe(false);
  });

  it("opens with noopener on the web", async () => {
    const open = vi.fn(() => ({}));
    vi.stubGlobal("window", { open });
    expect(await openReleaseUrl(ROOT)).toBe(true);
    expect(open).toHaveBeenCalledWith(ROOT, "_blank", "noopener,noreferrer");
  });
});
