import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ADR-006 / ADR-007 guards (source scans, not runtime proofs):
 *  1. the only network call of the update feature lives in lib/updates/githubReleases.ts;
 *  2. the only automatic check is the launch-time one in UpdatePrompt, which is native-only and goes through
 *     the policy in lib/updates/autoCheck.ts (off switch, once per 24 h);
 *  3. the only place that touches browser storage is lib/updates/prefs.ts;
 *  4. the privacy-critical modules (vault, sync, reminders) never import the update feature or the installer.
 */

const SRC = join(__dirname, "..", "..");
const rel = (p: string) => relative(SRC, p).split("\\").join("/");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
const code = (f: string) =>
  readFileSync(f, "utf8")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join("\n");

const UPDATE_FILES = ["lib/updates", "components/updates", "app/updates"].flatMap((d) => walk(join(SRC, d))).concat(
  ["lib/platform/openExternal.ts", "lib/platform/nativeOs.ts", "lib/platform/appInstaller.ts"].map((f) => join(SRC, f))
);

describe("update feature network surface", () => {
  it("scans the expected files", () => {
    expect(UPDATE_FILES.map(rel)).toEqual(expect.arrayContaining(["lib/updates/githubReleases.ts", "components/updates/UpdateApp.tsx", "app/updates/page.tsx"]));
  });

  it("calls fetch only from githubReleases.ts", () => {
    const hits = UPDATE_FILES.filter((f) => /(^|[^.\w])fetch\s*\(|doFetch\s*\(/.test(code(f))).map(rel);
    expect(hits).toEqual(["lib/updates/githubReleases.ts"]);
  });

  it("uses no other network primitive, history or logging", () => {
    for (const re of [/XMLHttpRequest/, /sendBeacon/, /new\s+WebSocket/, /new\s+EventSource/, /workerFetch/, /addHistoryEntry/, /indexedDB/, /document\.cookie/, /console\.(log|debug|info)/, /dangerouslySetInnerHTML/]) {
      expect(UPDATE_FILES.filter((f) => re.test(code(f))).map(rel), String(re)).toEqual([]);
    }
  });

  it("touches browser storage only in lib/updates/prefs.ts, and only its two keys", () => {
    const hits = UPDATE_FILES.filter((f) => /localStorage|sessionStorage/.test(code(f))).map(rel);
    expect(hits).toEqual(["lib/updates/prefs.ts"]);
    const keys = [...code(join(SRC, "lib/updates/prefs.ts")).matchAll(/"(fk\.[\w.]+)"/g)].map((m) => m[1]).sort();
    expect(keys).toEqual(["fk.updates.auto", "fk.updates.lastCheck"]);
  });

  it("the Updates page itself never checks on its own (no effects calling the checker, no timers)", () => {
    const ui = code(join(SRC, "components/updates/UpdateApp.tsx"));
    const effects = [...ui.matchAll(/useEffect\(\s*\(\)\s*=>\s*\{[\s\S]*?\},\s*\[[^\]]*\]\s*\)/g)].map((m) => m[0]);
    expect(effects.filter((e) => /\bcheck\b|fetchLatestRelease/.test(e))).toEqual([]);
    expect(ui).not.toMatch(/setInterval|setTimeout/);
  });

  it("the launch-time check exists in exactly one place and is native-only", () => {
    const callers = UPDATE_FILES.filter((f) => /fetchLatestRelease\s*\(/.test(code(f))).map(rel).sort();
    // githubReleases defines it, UpdateApp.tsx is the manual button, UpdatePrompt.tsx is the launch-time check.
    expect(callers).toEqual(["components/updates/UpdatePrompt.tsx", "components/updates/UpdateApp.tsx", "lib/updates/githubReleases.ts"].sort());

    const users = UPDATE_FILES.filter((f) => /checkOnLaunch|runLaunchCheckOnce/.test(code(f))).map(rel).sort();
    expect(users).toEqual(["components/updates/UpdatePrompt.tsx", "lib/updates/autoCheck.ts"]);

    const prompt = code(join(SRC, "components/updates/UpdatePrompt.tsx"));
    expect(prompt).toMatch(/env\.kind\s*!==\s*"web"/); // the web build never checks
    expect(prompt).toMatch(/env\.os\s*!==\s*"ios"/); // iOS cannot install from the app
    expect(prompt).not.toMatch(/setInterval/);

    const policy = code(join(SRC, "lib/updates/autoCheck.ts"));
    expect(policy).toMatch(/shouldAutoCheck/); // off switch + 24 h
    expect(policy.indexOf("shouldAutoCheck")).toBeLessThan(policy.indexOf("fetchLatest()")); // decided before any request
  });

  it("UpdatePrompt is mounted once, from the root layout", () => {
    const layout = code(join(SRC, "app/layout.tsx"));
    expect(layout.match(/<UpdatePrompt\s*\/>/g)).toHaveLength(1);
  });

  it("the platform installer does not depend on the update feature", () => {
    expect(code(join(SRC, "lib/platform/appInstaller.ts"))).not.toMatch(/\/updates\//);
  });

  it("is imported only by the root layout, its own route and the platform link opener", () => {
    const importers = walk(SRC)
      .filter((f) => !rel(f).startsWith("__tests__/") && !rel(f).startsWith("lib/updates/") && !rel(f).startsWith("components/updates/"))
      .filter((f) => /@\/(lib|components)\/updates\//.test(code(f)))
      .map(rel)
      .sort();
    expect(importers).toEqual(["app/layout.tsx", "app/updates/page.tsx", "lib/platform/openExternal.ts"]);
  });
});

describe("privacy-critical modules do not depend on the update feature", () => {
  const ROOTS = ["lib/vault", "components/vault", "lib/reminders", "components/reminders", "lib/sync", "components/sync"].map((p) => join(SRC, p));
  it("has no import of updates, openExternal or the installer", () => {
    const files = ROOTS.flatMap(walk);
    expect(files.length).toBeGreaterThan(30);
    const hits = files.filter((f) => /\/updates\/|platform\/openExternal|platform\/nativeOs|platform\/appInstaller/.test(code(f))).map(rel);
    expect(hits).toEqual([]);
  });
});
