import type { AuditFinding, FindingType } from "@/lib/vault/domain/audit";
import type { Reminder, ReminderPriority } from "./types";

/**
 * Turns local audit findings into generic reminders. Nothing here names a service or item; the only
 * link back is a random item id. The result is stored in the (unencrypted) reminders database, so
 * it must stay free of secrets.
 */

const PRIORITY: Record<FindingType, ReminderPriority> = {
  api_key_expired: "important",
  api_key_expiring: "normal",
  api_key_rotation_due: "normal",
  weak_password: "quiet",
  reused_password: "quiet",
  old_password: "quiet",
};

export function vaultReminderId(f: Pick<AuditFinding, "type" | "itemId">): string {
  return `vault:${f.type}:${f.itemId}`;
}

export interface VaultSyncPlan {
  upserts: Reminder[];
  removeIds: string[];
}

export function planVaultSync(findings: AuditFinding[], existing: Reminder[], now: Date): VaultSyncPlan {
  const byId = new Map(existing.filter((r) => r.source === "vault").map((r) => [r.id, r]));
  const seen = new Set<string>();
  const upserts: Reminder[] = [];
  const iso = now.toISOString();

  for (const f of findings) {
    const id = vaultReminderId(f);
    if (seen.has(id)) continue;
    seen.add(id);
    const prev = byId.get(id);
    const dueAt = f.dueAt ?? prev?.dueAt ?? iso;
    if (prev && prev.dueAt === dueAt && prev.priority === PRIORITY[f.type]) continue; // unchanged: keep user's state
    upserts.push({
      id,
      title: "",
      dueAt,
      priority: PRIORITY[f.type],
      // A moved deadline re-arms the reminder; otherwise keep what the user did with it.
      state: prev && prev.dueAt === dueAt ? prev.state : "active",
      snoozedUntil: prev && prev.dueAt === dueAt ? prev.snoozedUntil : undefined,
      lastNotifiedAt: prev && prev.dueAt === dueAt ? prev.lastNotifiedAt : undefined,
      source: "vault",
      vaultType: f.type,
      linkedItemId: f.itemId,
      createdAt: prev?.createdAt ?? iso,
      updatedAt: iso,
    });
  }
  const removeIds = [...byId.keys()].filter((id) => !seen.has(id));
  return { upserts, removeIds };
}
