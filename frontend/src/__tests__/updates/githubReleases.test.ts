import { describe, expect, it, vi } from "vitest";
import { fetchLatestRelease, parseLatestRelease, sanitizeText, UpdateCheckError } from "@/lib/updates/githubReleases";
import { LATEST_RELEASE_API_URL } from "@/lib/updates/constants";

const BASE = "https://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.0";
function payload(over: Record<string, unknown> = {}) {
  return {
    tag_name: "v0.3.0",
    name: "FormaKnot v0.3.0",
    body: "Notes\r\n- one",
    draft: false,
    prerelease: false,
    published_at: "2026-12-07T08:36:59Z",
    html_url: "https://evil.example/ignored",
    assets: [
      { name: "FormaKnot_0.3.0_x64-setup.exe", browser_download_url: `${BASE}/FormaKnot_0.3.0_x64-setup.exe`, size: 52_000_000 },
      { name: "app-release.apk", browser_download_url: `${BASE}/app-release.apk`, size: 26_066_900 },
      { name: "SHA256SUMS.txt", browser_download_url: `${BASE}/SHA256SUMS.txt`, size: 600 },
    ],
    ...over,
  };
}
const ok = (body: unknown) => Promise.resolve(new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 }));
const status = (code: number) => Promise.resolve(new Response("{}", { status: code }));

describe("parseLatestRelease", () => {
  it("keeps only validated fields and builds its own page URL", () => {
    const r = parseLatestRelease(payload());
    expect(r.versionText).toBe("0.3.0");
    expect(r.pageUrl).toBe("https://github.com/Iwnots-Studio/FormaKnots/releases/tag/v0.3.0");
    expect(r.notes).toBe("Notes\n- one");
    expect(r.assets.map((a) => a.name)).toEqual(["FormaKnot_0.3.0_x64-setup.exe", "app-release.apk", "SHA256SUMS.txt"]);
  });

  it("rejects drafts, pre-releases and non-plain tags", () => {
    for (const over of [{ draft: true }, { prerelease: true }, { tag_name: "v0.3.0-rc1" }, { tag_name: "nightly" }, { tag_name: 3 }]) {
      expect(() => parseLatestRelease(payload(over)), JSON.stringify(over)).toThrowError(UpdateCheckError);
    }
    for (const bad of [null, [], "x", 5]) expect(() => parseLatestRelease(bad)).toThrowError(UpdateCheckError);
  });

  it("drops assets whose URL is not under this repo and this exact tag", () => {
    const r = parseLatestRelease(
      payload({
        assets: [
          { name: "a.exe", browser_download_url: "https://evil.example/a.exe", size: 1 },
          { name: "b.exe", browser_download_url: "https://github.com/Other/Repo/releases/download/v0.3.0/b.exe", size: 1 },
          { name: "c.exe", browser_download_url: "https://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.2.9/c.exe", size: 1 },
          { name: "d.exe", browser_download_url: `${BASE}/d.exe?token=1`, size: 1 },
          { name: "e.exe", browser_download_url: `${BASE}/../e.exe`, size: 1 },
          { name: "f.exe", browser_download_url: `${BASE}/sub/f.exe`, size: 1 },
          { name: "../g.exe", browser_download_url: `${BASE}/g.exe`, size: 1 },
          { name: "ok.exe", browser_download_url: `${BASE}/ok.exe`, size: -5 },
          "junk",
          null,
        ],
      })
    );
    expect(r.assets).toEqual([{ name: "ok.exe", url: `${BASE}/ok.exe`, size: 0 }]);
  });

  it("tolerates a missing or malformed asset list and bad dates", () => {
    expect(parseLatestRelease(payload({ assets: undefined })).assets).toEqual([]);
    expect(parseLatestRelease(payload({ assets: "nope", published_at: "not a date" })).publishedAt).toBeNull();
  });
});

describe("sanitizeText", () => {
  it("strips control characters, normalises newlines and truncates", () => {
    expect(sanitizeText("a\u0000b\u0007c\r\nd\te", 100)).toBe("abc\nd\te");
    expect(sanitizeText("x".repeat(50), 10)).toBe(`${"x".repeat(10)}…`);
    expect(sanitizeText(42, 10)).toBe("");
  });
  it("keeps markup as inert text", () => {
    expect(sanitizeText("<img src=x onerror=alert(1)>", 100)).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("fetchLatestRelease", () => {
  it("makes exactly one minimal, credential-free GET", async () => {
    const f = vi.fn(() => ok(payload()));
    const r = await fetchLatestRelease({ fetchImpl: f as unknown as typeof fetch });
    expect(r.tag).toBe("v0.3.0");
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(LATEST_RELEASE_API_URL);
    expect(init).toMatchObject({ method: "GET", credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error" });
    expect(init?.headers).toEqual({ Accept: "application/vnd.github+json" });
    expect(init?.body).toBeUndefined();
  });

  const cases: Array<[string, () => Promise<Response>, string]> = [
    ["403 -> rate_limited", () => status(403), "rate_limited"],
    ["429 -> rate_limited", () => status(429), "rate_limited"],
    ["404 -> not_found", () => status(404), "not_found"],
    ["500 -> http", () => status(500), "http"],
    ["network failure -> offline", () => Promise.reject(new TypeError("Failed to fetch")), "offline"],
    ["invalid JSON -> bad_response", () => ok("<html>"), "bad_response"],
    ["huge body -> bad_response", () => ok("x".repeat(1_000_001)), "bad_response"],
    ["wrong shape -> bad_response", () => ok({ hello: "world" }), "bad_response"],
  ];
  for (const [name, impl, code] of cases) {
    it(name, async () => {
      await expect(fetchLatestRelease({ fetchImpl: impl as unknown as typeof fetch })).rejects.toMatchObject({ code });
    });
  }

  it("times out when the server never answers", async () => {
    const hang = ((_u: unknown, init?: RequestInit) =>
      new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))))) as unknown as typeof fetch;
    await expect(fetchLatestRelease({ fetchImpl: hang, timeoutMs: 20 })).rejects.toMatchObject({ code: "timeout" });
  });

  it("reports cancellation from the caller, not a timeout", async () => {
    const hang = ((_u: unknown, init?: RequestInit) =>
      new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))))) as unknown as typeof fetch;
    const ctrl = new AbortController();
    const p = fetchLatestRelease({ fetchImpl: hang, signal: ctrl.signal, timeoutMs: 5000 });
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ code: "cancelled" });
    const already = new AbortController();
    already.abort();
    await expect(fetchLatestRelease({ fetchImpl: hang, signal: already.signal })).rejects.toMatchObject({ code: "cancelled" });
  });
});
