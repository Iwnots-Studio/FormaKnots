import type { LatestRelease } from "./githubReleases";
import { shouldAutoCheck } from "./prefs";
import { classifyUpdate, type SemVer } from "./version";

/** Everything the launch-time check touches, injected so the policy can be tested without a browser. */
export interface AutoCheckDeps {
  enabled: () => boolean;
  lastCheckMs: () => number | null;
  now: () => number;
  fetchLatest: () => Promise<LatestRelease>;
  markChecked: (nowMs: number) => void;
  installed: () => SemVer | null;
}

/**
 * The launch-time policy (ADR-007): returns the release to offer, or `null` when nothing should be shown.
 *
 * - Disabled, or checked less than 24 h ago: no request at all.
 * - A failed request (offline, rate limit, odd response) is silent and is NOT recorded as a check,
 *   so the next launch tries again.
 * - A successful request is recorded even when there is nothing new, which is what limits it to once a day.
 * - Offered only when the installed version is known and strictly older. An unreadable installed version
 *   never produces a prompt, because "newer than what?" cannot be answered.
 */
export async function checkOnLaunch(d: AutoCheckDeps): Promise<LatestRelease | null> {
  const nowMs = d.now();
  if (!shouldAutoCheck({ enabled: d.enabled(), lastCheckMs: d.lastCheckMs(), nowMs })) return null;
  let release: LatestRelease;
  try {
    release = await d.fetchLatest();
  } catch {
    return null;
  }
  d.markChecked(nowMs);
  return classifyUpdate(d.installed(), release.version) === "update-available" ? release : null;
}
