import { planWant } from "./merge";
import {
  SyncError,
  type DomainAdapter,
  type DomainReport,
  type ManifestEntry,
  type SyncDomain,
  type SyncItem,
  type SyncReport,
  type Transport,
} from "./types";

/**
 * Symmetric sync protocol (see docs/sync/ARCHITECTURE_SYNC.md §4). Both sides run `runSync` with the same
 * steps in lock-step: HELLO, then per domain MANIFEST -> WANT -> items -> DONE. Pure TypeScript over a
 * `Transport`, so it is tested with an in-memory pipe and used unchanged over WebRTC.
 */

export const PROTOCOL_VERSION = 1;
const DEFAULT_MAX_ITEM_BYTES = 64 * 1024 * 1024;
const CHUNK = 48 * 1024; // the secure channel fragments to 16 KiB wire messages

const T = { HELLO: 1, MANIFEST: 2, WANT: 3, ITEM: 4, CHUNK: 5, ITEM_END: 6, DONE: 7 } as const;

const te = new TextEncoder();
const td = new TextDecoder();

function jsonFrame(type: number, body: unknown): Uint8Array {
  const payload = te.encode(JSON.stringify(body));
  const out = new Uint8Array(1 + payload.length);
  out[0] = type;
  out.set(payload, 1);
  return out;
}

function parseJson<T>(frame: Uint8Array): T {
  try {
    return JSON.parse(td.decode(frame.subarray(1))) as T;
  } catch {
    throw new SyncError("protocol", "Malformed control frame.");
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SyncProgress {
  domain: SyncDomain;
  phase: "manifest" | "receiving" | "sending";
  done: number;
  total: number;
}

export interface RunOptions {
  deviceName: string;
  /** Domains the user turned on for this session. */
  domains: SyncDomain[];
  adapters: Partial<Record<SyncDomain, DomainAdapter>>;
  onProgress?: (p: SyncProgress) => void;
  signal?: AbortSignal;
}

class Inbox {
  constructor(private readonly t: Transport, private readonly signal?: AbortSignal) {}
  async next(expect?: number): Promise<Uint8Array> {
    if (this.signal?.aborted) throw new SyncError("cancelled", "Sync cancelled.");
    const f = await this.t.recv();
    if (!f || f.length === 0) throw new SyncError("closed", "The other device disconnected.");
    if (expect !== undefined && f[0] !== expect) throw new SyncError("protocol", `Unexpected frame ${f[0]} (wanted ${expect}).`);
    return f;
  }
}

async function sendItem(t: Transport, domain: SyncDomain, item: SyncItem): Promise<void> {
  const hash = await sha256Hex(item.bytes);
  await t.send(jsonFrame(T.ITEM, { domain, id: item.id, ts: item.ts, del: item.del, size: item.bytes.length }));
  for (let off = 0; off < item.bytes.length; off += CHUNK) {
    const part = item.bytes.subarray(off, Math.min(item.bytes.length, off + CHUNK));
    const f = new Uint8Array(1 + part.length);
    f[0] = T.CHUNK;
    f.set(part, 1);
    await t.send(f);
  }
  await t.send(jsonFrame(T.ITEM_END, { sha256: hash }));
}

async function receiveItem(
  inbox: Inbox,
  head: Uint8Array,
  adapter: DomainAdapter,
  wanted: Set<string>
): Promise<{ item: SyncItem | null }> {
  const h = parseJson<{ domain: SyncDomain; id: string; ts: string; del: boolean; size: number }>(head);
  const cap = adapter.maxItemBytes ?? DEFAULT_MAX_ITEM_BYTES;
  if (h.domain !== adapter.domain || !wanted.has(h.id)) throw new SyncError("protocol", "Received an item that was not requested.");
  if (!Number.isInteger(h.size) || h.size < 0 || h.size > cap) throw new SyncError("protocol", "Item size is out of range.");
  if (typeof h.ts !== "string" || Number.isNaN(Date.parse(h.ts))) throw new SyncError("protocol", "Item has an invalid timestamp.");
  const buf = new Uint8Array(h.size);
  let got = 0;
  for (;;) {
    const f = await inbox.next();
    if (f[0] === T.CHUNK) {
      const part = f.subarray(1);
      if (got + part.length > h.size) throw new SyncError("protocol", "Item is larger than announced.");
      buf.set(part, got);
      got += part.length;
      continue;
    }
    if (f[0] === T.ITEM_END) {
      if (got !== h.size) throw new SyncError("integrity", "Item is incomplete.");
      const { sha256 } = parseJson<{ sha256: string }>(f);
      if ((await sha256Hex(buf)) !== sha256) throw new SyncError("integrity", "Item failed its integrity check.");
      wanted.delete(h.id);
      return { item: { id: h.id, ts: h.ts, del: Boolean(h.del), bytes: buf } };
    }
    throw new SyncError("protocol", "Unexpected frame inside an item.");
  }
}

export async function runSync(t: Transport, opts: RunOptions): Promise<SyncReport> {
  const inbox = new Inbox(t, opts.signal);

  await t.send(jsonFrame(T.HELLO, { v: PROTOCOL_VERSION, device: opts.deviceName, domains: opts.domains }));
  const hello = parseJson<{ v: number; device: string; domains: SyncDomain[] }>(await inbox.next(T.HELLO));
  if (hello.v !== PROTOCOL_VERSION) throw new SyncError("version", "The other device uses a different sync version.");
  const common = opts.domains.filter((d) => hello.domains.includes(d) && opts.adapters[d]);

  const reports: DomainReport[] = [];
  for (const domain of common) {
    const adapter = opts.adapters[domain]!;
    const report: DomainReport = { domain, received: 0, sent: 0, applied: 0, skipped: 0 };

    const local = await adapter.manifest();
    await t.send(jsonFrame(T.MANIFEST, { domain, entries: local }));
    const remoteMsg = parseJson<{ domain: SyncDomain; entries: ManifestEntry[] }>(await inbox.next(T.MANIFEST));
    if (remoteMsg.domain !== domain || !Array.isArray(remoteMsg.entries)) throw new SyncError("protocol", "Manifest mismatch.");
    opts.onProgress?.({ domain, phase: "manifest", done: 1, total: 1 });

    const blocked = (await adapter.preflight?.(remoteMsg.entries)) ?? null;
    const want = blocked ? [] : planWant(local, remoteMsg.entries);
    await t.send(jsonFrame(T.WANT, { domain, ids: want, blocked }));
    const peer = parseJson<{ domain: SyncDomain; ids: string[]; blocked: string | null }>(await inbox.next(T.WANT));
    if (blocked || peer.blocked) {
      report.blocked = blocked ?? peer.blocked ?? "blocked";
      reports.push(report);
      continue;
    }

    // Send what the peer asked for (never more than they asked).
    const localIds = new Set(local.map((e) => e.id));
    const toSend = peer.ids.filter((id) => localIds.has(id));
    for (const [i, id] of toSend.entries()) {
      const item = await adapter.read(id);
      if (!item) continue;
      if (item.bytes.length > (adapter.maxItemBytes ?? DEFAULT_MAX_ITEM_BYTES)) continue;
      await sendItem(t, domain, item);
      report.sent += 1;
      opts.onProgress?.({ domain, phase: "sending", done: i + 1, total: toSend.length });
    }
    await t.send(jsonFrame(T.DONE, { domain }));

    // Receive what we asked for, until the peer says it is done with this domain.
    const wanted = new Set(want);
    for (;;) {
      const f = await inbox.next();
      if (f[0] === T.DONE) break;
      if (f[0] !== T.ITEM) throw new SyncError("protocol", "Unexpected frame while receiving.");
      const { item } = await receiveItem(inbox, f, adapter, wanted);
      report.received += 1;
      if (item) {
        const outcome = await adapter.apply(item);
        if (outcome === "applied") report.applied += 1;
        else report.skipped += 1;
      }
      opts.onProgress?.({ domain, phase: "receiving", done: report.received, total: want.length });
    }
    // Items the peer could not send (too large, vanished) count as skipped.
    report.skipped += wanted.size;
    reports.push(report);
  }
  return { domains: reports, peerDevice: hello.device };
}
