import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Update compatibility guards (ADR-006 §3). They fail when someone changes an identity that would turn an
 * in-place update into a "different app" (data lost / Android refuses to install), or lets versions drift.
 */

const ROOT = join(__dirname, "..", "..", "..", "..");
const has = existsSync(join(ROOT, "apps")) && existsSync(join(ROOT, "backend"));
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const json = (p: string) => JSON.parse(read(p)) as Record<string, unknown>;

describe.skipIf(!has)("release manifests", () => {
  const version = (json("frontend/package.json").version as string) ?? "";

  it("frontend version is a plain x.y.z (what the update check can compare)", () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("every shipped manifest carries the same version", () => {
    const found: Record<string, string | undefined> = {
      "apps/desktop/package.json": json("apps/desktop/package.json").version as string,
      "apps/mobile/package.json": json("apps/mobile/package.json").version as string,
      "tauri.conf.json": json("apps/desktop/src-tauri/tauri.conf.json").version as string,
      "Cargo.toml": /^version\s*=\s*"([^"]+)"/m.exec(read("apps/desktop/src-tauri/Cargo.toml"))?.[1],
      "build.gradle versionName": /versionName\s+"([^"]+)"/.exec(read("apps/mobile/android/app/build.gradle"))?.[1],
      "backend pyproject": /^version\s*=\s*"([^"]+)"/m.exec(read("backend/pyproject.toml"))?.[1],
    };
    for (const [name, v] of Object.entries(found)) expect(v, name).toBe(version);
  });

  it("Android versionCode is a positive integer at or above the last published value (3)", () => {
    const m = /versionCode\s+(\d+)/.exec(read("apps/mobile/android/app/build.gradle"));
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(3);
  });

  it("app identity never changes (data and signature continuity)", () => {
    expect(json("apps/desktop/src-tauri/tauri.conf.json").identifier).toBe("id.iwnots.formaknot");
    expect(/applicationId\s+"([^"]+)"/.exec(read("apps/mobile/android/app/build.gradle"))?.[1]).toBe("id.iwnots.formaknot");
    expect(json("apps/mobile/capacitor.config.json").appId).toBe("id.iwnots.formaknot");
  });

  it("the Tauri CSP allows exactly one external host (api.github.com) and nothing broader", () => {
    const conf = json("apps/desktop/src-tauri/tauri.conf.json") as { app: { security: { csp: Record<string, string> } } };
    const csp = conf.app.security.csp;
    const connect = csp["connect-src"]!.split(/\s+/);
    expect(connect).toContain("https://api.github.com");
    const external = connect.filter((s) => /^(https?|wss?):/.test(s) && !s.startsWith("http://127.0.0.1") && s !== "http://ipc.localhost");
    expect(external).toEqual(["https://api.github.com"]);
    for (const [dir, value] of Object.entries(csp)) {
      expect(value, dir).not.toMatch(/(^|\s)(\*|https:|http:|data:\s*\*)(\s|$)/);
      if (dir !== "connect-src") expect(value, dir).not.toContain("github.com");
    }
  });
});
