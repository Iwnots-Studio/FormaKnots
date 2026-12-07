import type { VaultItem } from "./types";

/** Local password-health and key-lifecycle checks. Runs in the worker; returns ids only. */

export type FindingType =
  | "weak_password"
  | "reused_password"
  | "old_password"
  | "api_key_expiring"
  | "api_key_expired"
  | "api_key_rotation_due";

export interface AuditFinding {
  itemId: string;
  type: FindingType;
  /** When the condition becomes due (used to schedule reminders). */
  dueAt?: string;
}

export interface AuditOptions {
  oldPasswordDays: number;
  expiryWarningDays: number;
  rotationWarningDays: number;
}

export const DEFAULT_AUDIT: AuditOptions = { oldPasswordDays: 365, expiryWarningDays: 14, rotationWarningDays: 7 };

const DAY = 86_400_000;

/** Cheap structural weakness check (the editor shows a full zxcvbn score separately). */
export function isWeakPassword(pw: string): boolean {
  if (pw.length < 10) return true;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  if (pw.length < 14 && classes < 3) return true;
  if (/^(.)\1+$/.test(pw)) return true;
  return /^(password|passw0rd|qwerty|123456|admin|letmein|iloveyou|sandi|rahasia)/i.test(pw);
}

export function auditItems(items: VaultItem[], now = new Date(), opts: AuditOptions = DEFAULT_AUDIT): AuditFinding[] {
  const findings: AuditFinding[] = [];
  const t = now.getTime();
  const byPassword = new Map<string, string[]>();

  for (const item of items) {
    if (item.kind === "login" && item.password) {
      if (isWeakPassword(item.password)) findings.push({ itemId: item.id, type: "weak_password" });
      const ids = byPassword.get(item.password) ?? [];
      ids.push(item.id);
      byPassword.set(item.password, ids);
      const changed = Date.parse(item.passwordChangedAt);
      if (!Number.isNaN(changed) && t - changed > opts.oldPasswordDays * DAY) {
        findings.push({
          itemId: item.id,
          type: "old_password",
          dueAt: new Date(changed + opts.oldPasswordDays * DAY).toISOString(),
        });
      }
    }
    if (item.kind === "apiKey") {
      if (item.expiresAt) {
        const exp = Date.parse(item.expiresAt);
        if (exp <= t) findings.push({ itemId: item.id, type: "api_key_expired", dueAt: item.expiresAt });
        else if (exp - t <= opts.expiryWarningDays * DAY) {
          findings.push({ itemId: item.id, type: "api_key_expiring", dueAt: item.expiresAt });
        }
      }
      if (item.rotateEveryDays) {
        const from = Date.parse(item.lastRotatedAt ?? item.createdAt);
        const due = from + item.rotateEveryDays * DAY;
        if (due - t <= opts.rotationWarningDays * DAY) {
          findings.push({ itemId: item.id, type: "api_key_rotation_due", dueAt: new Date(due).toISOString() });
        }
      }
    }
  }
  for (const ids of byPassword.values()) {
    if (ids.length > 1) for (const id of ids) findings.push({ itemId: id, type: "reused_password" });
  }
  return findings;
}
