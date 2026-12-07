import type { ManifestEntry } from "./types";

/** True when the remote entry should replace the local one (or the local one is missing). */
export function remoteWins(local: ManifestEntry | undefined, remote: ManifestEntry): boolean {
  if (!local) return true;
  const l = Date.parse(local.ts);
  const r = Date.parse(remote.ts);
  if (Number.isNaN(r)) return false;
  if (Number.isNaN(l)) return true;
  if (r !== l) return r > l;
  // Same instant: a deletion beats a live item; two live items are treated as identical.
  return Boolean(remote.del) && !local.del;
}

/** Ids the local side wants from the remote manifest. Tombstones for unknown items are wanted too. */
export function planWant(local: ManifestEntry[], remote: ManifestEntry[]): string[] {
  const byId = new Map(local.map((e) => [e.id, e]));
  return remote.filter((r) => remoteWins(byId.get(r.id), r)).map((r) => r.id);
}
