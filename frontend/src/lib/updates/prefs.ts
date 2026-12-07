/**
 * Preferences of the launch-time update check (ADR-007). This is the only update module that touches
 * browser storage, and it stores two plain values: an on/off switch and the time of the last check.
 * Nothing about the user, the device or the installed version is ever stored or sent.
 */

const KEY_AUTO = "fk.updates.auto";
const KEY_LAST = "fk.updates.lastCheck";

/** At most one automatic check per 24 hours. */
export const AUTO_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // blocked storage (private mode, policy): behave as defaults
  }
}

/** On unless the user switched it off. A missing or unreadable value means "on" (the default). */
export function getAutoCheckEnabled(): boolean {
  try {
    return storage()?.getItem(KEY_AUTO) !== "0";
  } catch {
    return true;
  }
}

export function setAutoCheckEnabled(enabled: boolean): void {
  try {
    storage()?.setItem(KEY_AUTO, enabled ? "1" : "0");
  } catch {
    // ignore: the choice then only lasts until the next launch
  }
}

export function getLastCheckMs(): number | null {
  try {
    const n = Number(storage()?.getItem(KEY_LAST));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function markChecked(nowMs: number): void {
  try {
    storage()?.setItem(KEY_LAST, String(Math.trunc(nowMs)));
  } catch {
    // ignore
  }
}

export interface DueInput {
  enabled: boolean;
  lastCheckMs: number | null;
  nowMs: number;
  intervalMs?: number;
}

/**
 * Whether a launch-time check is due. A stored time in the future (the clock was set back) counts as
 * due, otherwise a wrong clock could silence update checks for years.
 */
export function shouldAutoCheck({ enabled, lastCheckMs, nowMs, intervalMs = AUTO_CHECK_INTERVAL_MS }: DueInput): boolean {
  if (!enabled) return false;
  if (lastCheckMs === null) return true;
  if (lastCheckMs > nowMs) return true;
  return nowMs - lastCheckMs >= intervalMs;
}
