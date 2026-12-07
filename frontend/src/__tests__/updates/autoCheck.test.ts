import { describe, expect, it, vi } from "vitest";
import { checkOnLaunch, type AutoCheckDeps } from "@/lib/updates/autoCheck";
import type { LatestRelease } from "@/lib/updates/githubReleases";
import { parseVersion } from "@/lib/updates/version";

const NOW = 1_800_000_000_000;
const H = 3_600_000;

function release(v: string): LatestRelease {
  return { version: parseVersion(v)!, versionText: v, tag: `v${v}`, title: v, notes: "", publishedAt: null, pageUrl: `https://github.com/Iwnots-Studio/FormaKnots/releases/tag/v${v}`, assets: [] };
}

function deps(over: Partial<AutoCheckDeps> = {}) {
  const d = {
    enabled: vi.fn(() => true),
    lastCheckMs: vi.fn<() => number | null>(() => null),
    now: vi.fn(() => NOW),
    fetchLatest: vi.fn(async () => release("0.3.1")),
    markChecked: vi.fn(),
    installed: vi.fn(() => parseVersion("0.3.0")),
    ...over,
  };
  return d;
}

describe("checkOnLaunch (ADR-007 policy)", () => {
  it("offers a strictly newer release and records the check", async () => {
    const d = deps();
    const r = await checkOnLaunch(d);
    expect(r?.versionText).toBe("0.3.1");
    expect(d.fetchLatest).toHaveBeenCalledTimes(1);
    expect(d.markChecked).toHaveBeenCalledWith(NOW);
  });

  it("makes no request at all when switched off", async () => {
    const d = deps({ enabled: vi.fn(() => false) });
    expect(await checkOnLaunch(d)).toBeNull();
    expect(d.fetchLatest).not.toHaveBeenCalled();
    expect(d.markChecked).not.toHaveBeenCalled();
  });

  it("makes no request within 24 hours of the last successful check", async () => {
    const d = deps({ lastCheckMs: vi.fn(() => NOW - 23 * H) });
    expect(await checkOnLaunch(d)).toBeNull();
    expect(d.fetchLatest).not.toHaveBeenCalled();
  });

  it("checks again once 24 hours have passed", async () => {
    const d = deps({ lastCheckMs: vi.fn(() => NOW - 24 * H) });
    expect((await checkOnLaunch(d))?.versionText).toBe("0.3.1");
  });

  it("a failed request is silent and is NOT recorded, so the next launch retries", async () => {
    const d = deps({
      fetchLatest: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    expect(await checkOnLaunch(d)).toBeNull();
    expect(d.markChecked).not.toHaveBeenCalled();
  });

  it("records a successful check even when already up to date (this is what limits it to once a day)", async () => {
    const d = deps({ fetchLatest: vi.fn(async () => release("0.3.0")) });
    expect(await checkOnLaunch(d)).toBeNull();
    expect(d.markChecked).toHaveBeenCalledWith(NOW);
  });

  it("never offers an older or equal release", async () => {
    for (const v of ["0.2.9", "0.3.0"]) {
      expect(await checkOnLaunch(deps({ fetchLatest: vi.fn(async () => release(v)) }))).toBeNull();
    }
  });

  it("never prompts when the installed version is unknown", async () => {
    const d = deps({ installed: vi.fn(() => null) });
    expect(await checkOnLaunch(d)).toBeNull();
    expect(d.fetchLatest).toHaveBeenCalledTimes(1); // the request happened, but nothing is offered
  });

  it("does not silence checks when the stored time is in the future", async () => {
    const d = deps({ lastCheckMs: vi.fn(() => NOW + 10 * 24 * H) });
    expect((await checkOnLaunch(d))?.versionText).toBe("0.3.1");
  });
});
