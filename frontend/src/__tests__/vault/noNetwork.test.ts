import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/** Guard for the "no network from the vault" rule (CLAUDE.md / ADR-001). Source scan, not a runtime proof. */

const SRC = join(__dirname, "..", "..");
const ROOTS = ["lib/vault", "components/vault", "lib/reminders"].map((p) => join(SRC, p));
const FORBIDDEN: Array<[string, RegExp]> = [
  ["fetch(", /(^|[^.\w])fetch\s*\(/],
  ["XMLHttpRequest", /XMLHttpRequest/],
  ["sendBeacon", /sendBeacon/],
  ["WebSocket", /new\s+WebSocket/],
  ["EventSource", /new\s+EventSource/],
  ["importScripts(http", /importScripts\s*\(\s*["'`]https?:/],
  ["workerFetch", /workerFetch/],
  ["addHistoryEntry", /addHistoryEntry\s*\(/],
  ["console.log", /console\.(log|debug|info)\s*\(/],
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe("vault/reminders source hygiene", () => {
  const files = ROOTS.flatMap(walk);
  it("scans a meaningful number of files", () => {
    expect(files.length).toBeGreaterThan(20);
  });
  for (const [name, re] of FORBIDDEN) {
    it(`contains no ${name}`, () => {
      const hits = files.filter((f) => {
        const code = readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
        return re.test(code);
      });
      expect(hits.map((f) => relative(SRC, f))).toEqual([]);
    });
  }
});
