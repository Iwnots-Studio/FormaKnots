import {
  CHECK_TIMEOUT_MS,
  LATEST_RELEASE_API_URL,
  MAX_ASSETS,
  MAX_NOTES_CHARS,
  MAX_RESPONSE_CHARS,
  RELEASES_PAGE_URL,
  RELEASE_DOWNLOAD_PREFIX,
} from "./constants";
import { formatVersion, parseVersion, type SemVer } from "./version";

/**
 * The ONLY module in the app allowed to call `fetch` for the update check (guarded by a test).
 * One GET, no credentials, no referrer, no identifiers, no retries (ADR-006 D1/D2/D7).
 */

export type UpdateErrorCode = "offline" | "timeout" | "rate_limited" | "not_found" | "http" | "bad_response" | "cancelled";

export class UpdateCheckError extends Error {
  constructor(
    public readonly code: UpdateErrorCode,
    message: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = "UpdateCheckError";
  }
}

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface LatestRelease {
  version: SemVer;
  versionText: string;
  tag: string;
  title: string;
  /** Plain text only. Never rendered as HTML. */
  notes: string;
  publishedAt: string | null;
  /** Built locally from the tag, never taken from the response. */
  pageUrl: string;
  assets: ReleaseAsset[];
}

export interface FetchOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

export function sanitizeText(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  const clean = raw.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, "");
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

function parseAsset(raw: unknown, tag: string): ReleaseAsset | null {
  if (!isRecord(raw)) return null;
  const { name, browser_download_url: url, size } = raw;
  if (typeof name !== "string" || name.length === 0 || name.length > 200 || /[\\/\u0000-\u001f]/.test(name)) return null;
  if (typeof url !== "string") return null;
  // Must be a plain download URL under this repo and this exact tag.
  const expectedPrefix = `${RELEASE_DOWNLOAD_PREFIX}${encodeURIComponent(tag)}/`;
  if (!url.startsWith(expectedPrefix)) return null;
  const rest = url.slice(expectedPrefix.length);
  if (rest.length === 0 || /[?#]/.test(rest) || rest.includes("/") || rest.includes("..")) return null;
  return { name, url, size: typeof size === "number" && Number.isFinite(size) && size >= 0 ? size : 0 };
}

/** Validates the untrusted API payload and returns only fields the UI needs. */
export function parseLatestRelease(payload: unknown): LatestRelease {
  if (!isRecord(payload)) throw new UpdateCheckError("bad_response", "Unexpected response shape.");
  if (payload.draft === true || payload.prerelease === true) {
    throw new UpdateCheckError("bad_response", "Latest release is a draft or pre-release.");
  }
  const tag = payload.tag_name;
  const version = parseVersion(tag);
  if (typeof tag !== "string" || !version) throw new UpdateCheckError("bad_response", "Release tag is not a plain version.");

  const rawAssets = Array.isArray(payload.assets) ? payload.assets.slice(0, MAX_ASSETS) : [];
  const assets = rawAssets.map((a) => parseAsset(a, tag)).filter((a): a is ReleaseAsset => a !== null);

  const published = typeof payload.published_at === "string" && !Number.isNaN(Date.parse(payload.published_at)) ? payload.published_at : null;

  return {
    version,
    versionText: formatVersion(version),
    tag,
    title: sanitizeText(payload.name, 200) || tag,
    notes: sanitizeText(payload.body, MAX_NOTES_CHARS),
    publishedAt: published,
    pageUrl: `${RELEASES_PAGE_URL}/tag/${encodeURIComponent(tag)}`,
    assets,
  };
}

export async function fetchLatestRelease(opts: FetchOptions = {}): Promise<LatestRelease> {
  if (opts.signal?.aborted) throw new UpdateCheckError("cancelled", "The check was cancelled.");
  const doFetch = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? CHECK_TIMEOUT_MS);
  const onCallerAbort = () => controller.abort();
  if (opts.signal) {
    opts.signal.addEventListener("abort", onCallerAbort, { once: true });
  }

  try {
    let res: Response;
    try {
      res = await doFetch(LATEST_RELEASE_API_URL, {
        method: "GET",
        headers: { Accept: "application/vnd.github+json" },
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: controller.signal,
      });
    } catch (e) {
      if (timedOut) throw new UpdateCheckError("timeout", "The request timed out.");
      if (controller.signal.aborted) throw new UpdateCheckError("cancelled", "The check was cancelled.");
      throw new UpdateCheckError("offline", e instanceof Error ? e.message : "Network request failed.");
    }

    if (res.status === 403 || res.status === 429) throw new UpdateCheckError("rate_limited", "GitHub refused the request (rate limit).", res.status);
    if (res.status === 404) throw new UpdateCheckError("not_found", "No published release found.", 404);
    if (!res.ok) throw new UpdateCheckError("http", `GitHub answered ${res.status}.`, res.status);

    let text: string;
    try {
      text = await res.text();
    } catch {
      if (timedOut) throw new UpdateCheckError("timeout", "The request timed out.");
      throw new UpdateCheckError("bad_response", "Could not read the response.");
    }
    if (text.length > MAX_RESPONSE_CHARS) throw new UpdateCheckError("bad_response", "Response is unexpectedly large.");

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new UpdateCheckError("bad_response", "Response is not valid JSON.");
    }
    return parseLatestRelease(json);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onCallerAbort);
  }
}
