export interface SemVer {
  major: number;
  minor: number;
  patch: number;
}

const STRICT = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;

/**
 * Parses `1.2.3` or `v1.2.3`. Anything else (pre-release suffixes, build metadata, missing parts)
 * returns `null` on purpose: an unrecognised tag must never be offered as "newer".
 */
export function parseVersion(raw: unknown): SemVer | null {
  if (typeof raw !== "string") return null;
  const m = STRICT.exec(raw.trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

export function compareVersions(a: SemVer, b: SemVer): -1 | 0 | 1 {
  for (const k of ["major", "minor", "patch"] as const) {
    if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  }
  return 0;
}

export function formatVersion(v: SemVer): string {
  return `${v.major}.${v.minor}.${v.patch}`;
}

/**
 * Version baked in at build time from `frontend/package.json` (see next.config.ts).
 * `null` when it is missing or malformed, so the UI never claims "up to date" without knowing.
 */
export function getInstalledVersion(raw: string | undefined = process.env.NEXT_PUBLIC_APP_VERSION): SemVer | null {
  return parseVersion(raw);
}

export type UpdateStatus = "update-available" | "up-to-date" | "ahead" | "unknown";

export function classifyUpdate(installed: SemVer | null, latest: SemVer): UpdateStatus {
  if (!installed) return "unknown";
  const c = compareVersions(installed, latest);
  if (c < 0) return "update-available";
  if (c === 0) return "up-to-date";
  return "ahead";
}
