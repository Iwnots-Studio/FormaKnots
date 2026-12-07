import { effectiveDue } from "./recurrence";
import { atTime, inQuietHours, localDayKey, quietEndAt } from "./quietHours";
import type { Locale, Reminder, ReminderPrefs } from "./types";

/**
 * Plans OS notifications ahead of time for platforms that can fire them while the app is closed
 * (Android local notifications). Same privacy rules as planTick: vault-linked items stay generic.
 */

export interface ScheduledNotice {
  key: string;
  at: Date;
  title: string;
  body: string;
  /** "important" → loud channel, "digest" → quiet channel. */
  channel: "important" | "digest";
}

export function planScheduleAhead(
  reminders: Reminder[],
  now: Date,
  prefs: ReminderPrefs,
  locale: Locale,
  limit = 50
): ScheduledNotice[] {
  const id = locale === "id";
  const out: ScheduledNotice[] = [];
  const digestDays = new Map<string, { at: Date; count: number }>();

  for (const r of reminders) {
    if (r.state !== "active" || r.priority === "quiet") continue;
    let at = effectiveDue(r);
    if (Number.isNaN(at.getTime())) continue;

    if (r.priority === "important") {
      if (inQuietHours(at, prefs.quietStart, prefs.quietEnd) && !prefs.importantBypassQuiet) {
        at = quietEndAt(at, prefs.quietStart, prefs.quietEnd);
      }
      if (at.getTime() <= now.getTime()) at = new Date(now.getTime() + 5_000);
      out.push({
        key: `i:${r.id}`,
        at,
        title: "FormaKnot",
        body: r.source === "vault" ? (id ? "1 kredensial perlu perhatian" : "1 credential needs attention") : r.title,
        channel: "important",
      });
      continue;
    }

    // normal → one digest per local day, at the digest time on or after the due moment
    let day = atTime(at, prefs.digestTime);
    if (day.getTime() < at.getTime()) day = atTime(at, prefs.digestTime, 1);
    if (day.getTime() <= now.getTime()) day = atTime(now, prefs.digestTime, atTime(now, prefs.digestTime).getTime() > now.getTime() ? 0 : 1);
    const k = localDayKey(day);
    const cur = digestDays.get(k);
    if (cur) cur.count += 1;
    else digestDays.set(k, { at: day, count: 1 });
  }

  for (const [k, v] of digestDays) {
    out.push({
      key: `d:${k}`,
      at: v.at,
      title: "FormaKnot",
      body: id ? `${v.count} hal perlu perhatian` : `${v.count} things need attention`,
      channel: "digest",
    });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, limit);
}
