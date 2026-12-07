import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ADR-006 guards (source scans, not runtime proofs):
 *  1. the only network call of the update feature lives in lib/updates/githubReleases.ts;
 *  2. the privacy-critical modules (vault, sync, reminders) never import the update feature.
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
  ["lib/platform/openExternal.ts", "lib/platform/nativeOs.ts"].map((f) => join(SRC, f))
);

describe("update feature network surface", () => {
  it("scans the expected files", () => {
    expect(UPDATE_FILES.map(rel)).toEqual(expect.arrayContaining(["lib/updates/githubReleases.ts", "components/updates/UpdateApp.tsx", "app/updates/page.tsx"]));
  });

  it("calls fetch only from githubReleases.ts", () => {
    const hits = UPDATE_FILES.filter((f) => /(^|[^.\w])fetch\s*\(|doFetch\s*\(/.test(code(f))).map(rel);
    expect(hits).toEqual(["lib/updates/githubReleases.ts"]);
  });

  it("uses no other network primitive, storage, history or logging", () => {
    for (const re of [/XMLHttpRequest/, /sendBeacon/, /new\s+WebSocket/, /new\s+EventSource/, /workerFetch/, /addHistoryEntry/, /localStorage/, /indexedDB/, /document\.cookie/, /console\.(log|debug|info)/, /dangerouslySetInnerHTML/]) {
      expect(UPDATE_FILES.filter((f) => re.test(code(f))).map(rel), String(re)).toEqual([]);
    }
  });

  it("never triggers a check on its own (no timers/effects that call the checker)", () => {
    const ui = code(join(SRC, "components/updates/UpdateApp.tsx"));
    const effects = [...ui.matchAll(/useEffect\(\s*\(\)\s*=>\s*\{[\s\S]*?\},\s*\[[^\]]*\]\s*\)/g)].map((m) => m[0]);
    expect(effects.filter((e) => /\bcheck\b|fetchLatestRelease/.test(e))).toEqual([]);
    expect(ui).not.toMatch(/setInterval|setTimeout/);
  });

  it("is imported only by its own route and the platform link opener", () => {
    const importers = walk(SRC)
      .filter((f) => !rel(f).startsWith("__tests__/") && !rel(f).startsWith("lib/updates/") && !rel(f).startsWith("components/updates/"))
      .filter((f) => /@\/(lib|components)\/updates\//.test(code(f)))
      .map(rel)
      .sort();
    expect(importers).toEqual(["app/updates/page.tsx", "lib/platform/openExternal.ts"]);
  });
});

describe("privacy-critical modules do not depend on the update feature", () => {
  const ROOTS = ["lib/vault", "components/vault", "lib/reminders", "components/reminders", "lib/sync", "components/sync"].map((p) => join(SRC, p));
  it("has no import of updates or openExternal", () => {
    const files = ROOTS.flatMap(walk);
    expect(files.length).toBeGreaterThan(30);
    const hits = files.filter((f) => /\/updates\/|platform\/openExternal|platform\/nativeOs/.test(code(f))).map(rel);
    expect(hits).toEqual([]);
  });
});
