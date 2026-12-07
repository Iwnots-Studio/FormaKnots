import { effectiveDue } from "./recurrence";
import { atTime, inQuietHours, localDayKey } from "./quietHours";
import type { Locale, Reminder, ReminderPrefs } from "./types";

/** Quiet escalation ladder (see docs/ARCHITECTURE_VAULT_REMINDERS.md §8). Pure: no clock, no DOM. */

export interface OsNotice {
  title: string;
  body: string;
  tag: string;
}

export interface TickInput {
  reminders: Reminder[];
  now: Date;
  prefs: ReminderPrefs;
  appVisible: boolean;
  /** True when an OS notification can actually be delivered (permission granted, platform supports it). */
  osCapable: boolean;
  locale: Locale;
  /** OS notifications already sent today (for the daily cap). */
  notifiedToday: number;
  /** Local day key of the last digest ("YYYY-MM-DD"). */
  digestSentOn?: string;
}

export interface TickResult {
  /** Everything effectively due now (drives the bell dot and the Today strip). */
  due: Reminder[];
  /** Level 2: at most one in-app toast, summarising the newly due reminders. */
  toast: { count: number; text: string } | null;
  /** Level 4: individual or coalesced OS notice for "important" reminders. */
  notice: OsNotice | null;
  /** Level 3: once-a-day digest. */
  digest: OsNotice | null;
  /** Reminders that were surfaced this tick; the caller stores lastNotifiedAt for them. */
  markNotified: string[];
}

const T = {
  id: {
    brand: "FormaKnot",
    vaultOne: "1 kredensial perlu perhatian",
    vaultMany: (n: number) => `${n} kredensial perlu perhatian`,
    many: (n: number) => `${n} pengingat`,
    manyImportant: (n: number) => `${n} pengingat penting`,
    digest: (n: number) => `${n} hal perlu perhatian hari ini`,
    toastOne: (t: string) => `Pengingat: ${t}`,
    toastMany: (n: number) => `${n} hal perlu perhatian`,
  },
  en: {
    brand: "FormaKnot",
    vaultOne: "1 credential needs attention",
    vaultMany: (n: number) => `${n} credentials need attention`,
    many: (n: number) => `${n} reminders`,
    manyImportant: (n: number) => `${n} important reminders`,
    digest: (n: number) => `${n} things need attention today`,
    toastOne: (t: string) => `Reminder: ${t}`,
    toastMany: (n: number) => `${n} things need attention`,
  },
} as const;

/** Generic wording for vault-linked reminders; never includes a service or item name. */
export function reminderTitle(r: Reminder, locale: Locale): string {
  if (r.source !== "vault") return r.title;
  const id = locale === "id";
  switch (r.vaultType) {
    case "api_key_expired": return id ? "Ada API key yang sudah kedaluwarsa" : "An API key has expired";
    case "api_key_expiring": return id ? "Ada API key yang segera kedaluwarsa" : "An API key expires soon";
    case "api_key_rotation_due": return id ? "Ada API key yang perlu dirotasi" : "An API key is due for rotation";
    case "weak_password": return id ? "Ada password yang lemah" : "A password is weak";
    case "reused_password": return id ? "Ada password yang dipakai ulang" : "A password is reused";
    case "old_password": return id ? "Ada password yang sudah lama" : "A password is old";
    default: return id ? "Ada kredensial yang perlu perhatian" : "A credential needs attention";
  }
}

export function isDue(r: Reminder, now: Date): boolean {
  return r.state === "active" && effectiveDue(r).getTime() <= now.getTime();
}

function notifiedSince(r: Reminder): boolean {
  if (!r.lastNotifiedAt) return false;
  return new Date(r.lastNotifiedAt).getTime() >= effectiveDue(r).getTime();
}

function noticeText(list: Reminder[], locale: Locale, important: boolean): { title: string; body: string } {
  const t = T[locale];
  const allVault = list.every((r) => r.source === "vault");
  const anyVault = list.some((r) => r.source === "vault");
  if (list.length === 1) {
    const r = list[0];
    return { title: t.brand, body: r.source === "vault" ? t.vaultOne : r.title };
  }
  if (allVault) return { title: t.brand, body: t.vaultMany(list.length) };
  // Mixed or manual lists: when any vault item is involved, stay generic (never list titles).
  return { title: t.brand, body: anyVault || list.length > 1 ? (important ? t.manyImportant(list.length) : t.many(list.length)) : list[0].title };
}

export function planTick(input: TickInput): TickResult {
  const { reminders, now, prefs, appVisible, osCapable, locale } = input;
  const t = T[locale];
  const due = reminders.filter((r) => isDue(r, now)).sort((a, b) => effectiveDue(a).getTime() - effectiveDue(b).getTime());
  const result: TickResult = { due, toast: null, notice: null, digest: null, markNotified: [] };

  const quiet = inQuietHours(now, prefs.quietStart, prefs.quietEnd);
  const fresh = due.filter((r) => !notifiedSince(r) && r.priority !== "quiet");
  if (fresh.length === 0) return result;

  const bypass = (r: Reminder) => r.priority === "important" && prefs.importantBypassQuiet;
  const allowed = quiet ? fresh.filter(bypass) : fresh;

  if (appVisible) {
    // Level 2: one silent toast. In quiet hours only bypassing reminders qualify.
    if (allowed.length > 0) {
      result.toast = {
        count: allowed.length,
        text:
          allowed.length === 1
            ? t.toastOne(allowed[0].source === "vault" ? reminderTitle(allowed[0], locale) : allowed[0].title)
            : t.toastMany(allowed.length),
      };
      result.markNotified = allowed.map((r) => r.id);
    }
    return result;
  }

  if (!osCapable || !prefs.osNotifications) return result;

  const capLeft = Math.max(0, prefs.dailyCap - input.notifiedToday);

  // Level 4: important reminders, coalesced into one notice.
  const important = allowed.filter((r) => r.priority === "important");
  if (important.length > 0 && capLeft > 0) {
    const { title, body } = noticeText(important, locale, true);
    result.notice = { title, body, tag: "important" };
    result.markNotified.push(...important.map((r) => r.id));
  }

  // Level 3: once per day, after the digest time, outside quiet hours.
  const digestStart = atTime(now, prefs.digestTime);
  const rest = fresh.filter((r) => r.priority === "normal" && !result.markNotified.includes(r.id));
  const digestBudget = capLeft - (result.notice ? 1 : 0);
  if (!quiet && rest.length > 0 && now.getTime() >= digestStart.getTime() && input.digestSentOn !== localDayKey(now) && digestBudget > 0) {
    result.digest = { title: t.brand, body: t.digest(due.filter((r) => r.priority !== "quiet").length), tag: "digest" };
    result.markNotified.push(...rest.map((r) => r.id));
  }
  return result;
}

export interface SnoozeOption {
  key: "hour" | "afternoon" | "tomorrow" | "nextWeek";
  at: Date;
}

export function snoozeOptions(now: Date, prefs: ReminderPrefs): SnoozeOption[] {
  const out: SnoozeOption[] = [{ key: "hour", at: new Date(now.getTime() + 3_600_000) }];
  const afternoon = atTime(now, "16:00");
  if (afternoon.getTime() - now.getTime() > 30 * 60_000) out.push({ key: "afternoon", at: afternoon });
  out.push({ key: "tomorrow", at: atTime(now, prefs.digestTime, 1) });
  const daysToMonday = ((8 - now.getDay()) % 7) || 7;
  out.push({ key: "nextWeek", at: atTime(now, prefs.digestTime, daysToMonday) });
  return out;
}
