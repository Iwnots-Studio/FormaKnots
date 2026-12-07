export type SyncDomain = "vault" | "reminders" | "settings" | "history";
export const SYNC_DOMAINS: readonly SyncDomain[] = ["vault", "reminders", "settings", "history"] as const;

/** One line of a domain's manifest. `ts` is an ISO timestamp (last write); `del` marks a tombstone. */
export interface ManifestEntry {
  id: string;
  ts: string;
  del?: boolean;
  size?: number;
  /** Domain-specific identity (vault: header.createdAt) used by `preflight`. */
  tag?: string;
}

export interface SyncItem {
  id: string;
  ts: string;
  del: boolean;
  /** Empty for tombstones. */
  bytes: Uint8Array;
}

/** Result of applying one incoming item. */
export type ApplyOutcome = "applied" | "skipped";

export interface DomainAdapter {
  readonly domain: SyncDomain;
  manifest(): Promise<ManifestEntry[]>;
  read(id: string): Promise<SyncItem | null>;
  apply(item: SyncItem): Promise<ApplyOutcome>;
  /** Optional veto before any exchange (e.g. "different vault"). Returns a reason code or null. */
  preflight?(remote: ManifestEntry[]): Promise<string | null>;
  /** Per-item payload cap in bytes (items above are skipped on the sending side). */
  readonly maxItemBytes?: number;
}

export interface DomainReport {
  domain: SyncDomain;
  received: number;
  sent: number;
  applied: number;
  skipped: number;
  /** Set when the domain was not synchronised at all (e.g. "vault_conflict"). */
  blocked?: string;
}

export interface SyncReport {
  domains: DomainReport[];
  peerDevice: string;
}

/** Message pipe under the protocol. WebRTC supplies one; tests supply an in-memory pair. */
export interface Transport {
  send(frame: Uint8Array): Promise<void>;
  /** Next frame, or null when the peer closed. */
  recv(): Promise<Uint8Array | null>;
  close(): void;
}

export class SyncError extends Error {
  constructor(
    public readonly code: "protocol" | "integrity" | "closed" | "version" | "cancelled" | "expired",
    message: string
  ) {
    super(message);
    this.name = "SyncError";
  }
}
