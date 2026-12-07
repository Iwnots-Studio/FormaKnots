import { describe, expect, it } from "vitest";
import { findChecksumsAsset, formatBytes, pickPrimaryAsset } from "@/lib/updates/assets";
import { osFromUserAgent } from "@/lib/platform/nativeOs";
import type { ReleaseAsset } from "@/lib/updates/githubReleases";

const mk = (name: string): ReleaseAsset => ({ name, url: `https://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.0/${name}`, size: 1 });
// Real v0.3.0 asset names, plus the unsigned APK that v0.2.10 published.
const assets = [
  "app-release-unsigned.apk",
  "app-release.aab",
  "app-release.apk",
  "FormaKnot_0.3.0_aarch64.dmg",
  "FormaKnot_0.3.0_amd64.AppImage",
  "FormaKnot_0.3.0_amd64.deb",
  "FormaKnot_0.3.0_x64-setup.exe",
  "SHA256SUMS.txt",
].map(mk);

describe("pickPrimaryAsset", () => {
  it("chooses the right installer per OS", () => {
    expect(pickPrimaryAsset(assets, "windows")?.name).toBe("FormaKnot_0.3.0_x64-setup.exe");
    expect(pickPrimaryAsset(assets, "macos")?.name).toBe("FormaKnot_0.3.0_aarch64.dmg");
    expect(pickPrimaryAsset(assets, "linux")?.name).toBe("FormaKnot_0.3.0_amd64.AppImage");
    expect(pickPrimaryAsset(assets, "android")?.name).toBe("app-release.apk");
  });
  it("falls back to .deb on Linux and never offers an unsigned or .aab file on Android", () => {
    expect(pickPrimaryAsset(assets.filter((a) => !a.name.endsWith(".AppImage")), "linux")?.name).toBe("FormaKnot_0.3.0_amd64.deb");
    expect(pickPrimaryAsset([mk("app-release-unsigned.apk"), mk("app-release.aab")], "android")).toBeNull();
  });
  it("returns null for web, iOS, unknown OS and empty lists", () => {
    expect(pickPrimaryAsset(assets, null)).toBeNull();
    expect(pickPrimaryAsset(assets, "ios")).toBeNull();
    expect(pickPrimaryAsset([], "windows")).toBeNull();
  });
  it("finds the checksum file", () => {
    expect(findChecksumsAsset(assets)?.name).toBe("SHA256SUMS.txt");
    expect(findChecksumsAsset([])).toBeNull();
  });
});

describe("osFromUserAgent", () => {
  it("tells platforms apart (Android before Linux)", () => {
    expect(osFromUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36")).toBe("android");
    expect(osFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/126")).toBe("windows");
    expect(osFromUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15")).toBe("macos");
    expect(osFromUserAgent("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15")).toBe("linux");
    expect(osFromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("ios");
    expect(osFromUserAgent("curl/8")).toBeNull();
  });
});

describe("formatBytes", () => {
  it("formats sizes and hides unknown ones", () => {
    expect(formatBytes(0)).toBe("");
    expect(formatBytes(NaN)).toBe("");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(26_066_900)).toBe("24.9 MB");
  });
});
