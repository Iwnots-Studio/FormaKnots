import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTO_CHECK_INTERVAL_MS, getAutoCheckEnabled, getLastCheckMs, markChecked, setAutoCheckEnabled, shouldAutoCheck } from "@/lib/updates/prefs";

const H = 60 * 60 * 1000;

describe("shouldAutoCheck", () => {
  const now = 1_800_000_000_000;
  it("never runs when switched off, whatever the clock says", () => {
    expect(shouldAutoCheck({ enabled: false, lastCheckMs: null, nowMs: now })).toBe(false);
    expect(shouldAutoCheck({ enabled: false, lastCheckMs: now - 100 * H, nowMs: now })).toBe(false);
  });
  it("runs on first launch", () => {
    expect(shouldAutoCheck({ enabled: true, lastCheckMs: null, nowMs: now })).toBe(true);
  });
  it("waits a full 24 hours (boundary is inclusive at exactly 24 h)", () => {
    expect(shouldAutoCheck({ enabled: true, lastCheckMs: now - (24 * H - 1), nowMs: now })).toBe(false);
    expect(shouldAutoCheck({ enabled: true, lastCheckMs: now - 24 * H, nowMs: now })).toBe(true);
    expect(shouldAutoCheck({ enabled: true, lastCheckMs: now - 2 * H, nowMs: now })).toBe(false);
  });
  it("treats a stored time in the future (clock set back) as due", () => {
    expect(shouldAutoCheck({ enabled: true, lastCheckMs: now + 5 * 24 * H, nowMs: now })).toBe(true);
  });
  it("uses the 24 h default interval", () => {
    expect(AUTO_CHECK_INTERVAL_MS).toBe(24 * H);
  });
});

function fakeStorage(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}

describe("prefs storage", () => {
  beforeEach(() => vi.stubGlobal("window", { localStorage: fakeStorage() }));
  afterEach(() => vi.unstubAllGlobals());

  it("defaults to enabled and no last check", () => {
    expect(getAutoCheckEnabled()).toBe(true);
    expect(getLastCheckMs()).toBeNull();
  });
  it("the off switch persists and can be turned back on", () => {
    setAutoCheckEnabled(false);
    expect(getAutoCheckEnabled()).toBe(false);
    setAutoCheckEnabled(true);
    expect(getAutoCheckEnabled()).toBe(true);
  });
  it("stores only a plain number for the last check, and only the two known keys", () => {
    const s = fakeStorage();
    vi.stubGlobal("window", { localStorage: s });
    setAutoCheckEnabled(false);
    markChecked(1_800_000_000_000.9);
    expect(s.dump()).toEqual({ "fk.updates.auto": "0", "fk.updates.lastCheck": "1800000000000" });
    expect(getLastCheckMs()).toBe(1_800_000_000_000);
  });
  it("ignores garbage in storage", () => {
    vi.stubGlobal("window", { localStorage: fakeStorage({ "fk.updates.lastCheck": "abc", "fk.updates.auto": "yes" }) });
    expect(getLastCheckMs()).toBeNull();
    expect(getAutoCheckEnabled()).toBe(true); // only "0" turns it off
  });
  it("falls back to defaults and never throws when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    vi.stubGlobal("window", { localStorage: blocked });
    expect(getAutoCheckEnabled()).toBe(true);
    expect(getLastCheckMs()).toBeNull();
    expect(() => setAutoCheckEnabled(false)).not.toThrow();
    expect(() => markChecked(1)).not.toThrow();
  });
  it("works without a window (server render)", () => {
    vi.unstubAllGlobals();
    expect(getAutoCheckEnabled()).toBe(true);
    expect(() => markChecked(1)).not.toThrow();
  });
});
