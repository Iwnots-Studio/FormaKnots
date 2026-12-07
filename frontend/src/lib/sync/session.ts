import { idbReminderRepository } from "@/lib/reminders/idbReminderRepository";
import { getPlatformKind } from "@/lib/platform/runtime";
import { IdbVaultRepository } from "@/lib/vault/idbVaultRepository";
import { isVaultSupported } from "@/lib/vault/featureFlag";
import { createHistoryAdapter } from "./adapters/history";
import { createRemindersAdapter } from "./adapters/reminders";
import { createSettingsAdapter } from "./adapters/settings";
import { createVaultAdapter } from "./adapters/vault";
import { runSync, type RunOptions } from "./protocol";
import { confirmationCode, secureTransport, type Role } from "./secureChannel";
import type { DomainAdapter, SyncDomain, SyncReport, Transport } from "./types";

/** Domains this device can offer (vault only where the vault itself is supported, ADR-004). */
export function availableDomains(): SyncDomain[] {
  return isVaultSupported() ? ["vault", "reminders", "settings", "history"] : ["reminders", "settings", "history"];
}

export function buildAdapters(domains: SyncDomain[]): Partial<Record<SyncDomain, DomainAdapter>> {
  const out: Partial<Record<SyncDomain, DomainAdapter>> = {};
  for (const d of domains) {
    if (d === "vault" && isVaultSupported()) out.vault = createVaultAdapter(new IdbVaultRepository());
    if (d === "reminders") out.reminders = createRemindersAdapter(idbReminderRepository);
    if (d === "settings") out.settings = createSettingsAdapter();
    if (d === "history") out.history = createHistoryAdapter();
  }
  return out;
}

export function deviceLabel(): string {
  const kind = getPlatformKind();
  const name = kind === "tauri" ? "Windows" : kind === "capacitor" ? "Android" : "Web";
  return `FormaKnot ${name}`;
}

export interface SecuredLink {
  transport: Transport;
  code: string;
}

/** Wraps the raw data channel in the application-layer AEAD and derives the 6-digit check code. */
export async function secureLink(raw: Transport, secret: Uint8Array, salt: Uint8Array, role: Role): Promise<SecuredLink> {
  return { transport: await secureTransport(raw, secret, salt, role), code: await confirmationCode(secret, salt) };
}

export function runPairedSync(
  link: Transport,
  domains: SyncDomain[],
  onProgress?: RunOptions["onProgress"],
  signal?: AbortSignal
): Promise<SyncReport> {
  return runSync(link, { deviceName: deviceLabel(), domains, adapters: buildAdapters(domains), onProgress, signal });
}
