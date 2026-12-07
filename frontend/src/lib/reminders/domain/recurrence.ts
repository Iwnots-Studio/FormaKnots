import type { Recurrence, Reminder } from "./types";

const WEEK_MS = 7 * 86_400_000;

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function addMonthsClamped(d: Date, months: number, anchorDay: number): Date {
  const total = d.getFullYear() * 12 + d.getMonth() + months;
  const y = Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  const day = Math.min(anchorDay, daysInMonth(y, m));
  return new Date(y, m, day, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
}

function addDays(d: Date, n: number): Date {
  // Local wall-clock arithmetic so a 09:00 reminder stays 09:00 across DST changes.
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
}

function startOfWeek(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()).getTime();
}

export function normalizeInterval(n: unknown): number {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) && v >= 1 ? Math.min(v, 999) : 1;
}

/** The first occurrence strictly after `from`. */
export function nextOccurrence(from: Date, rec: Recurrence): Date {
  const n = normalizeInterval(rec.interval);
  switch (rec.freq) {
    case "daily":
      return addDays(from, n);
    case "weekly": {
      const days = [...new Set((rec.byWeekday ?? []).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))];
      if (days.length === 0) return addDays(from, 7 * n);
      const base = startOfWeek(from);
      for (let i = 1; i <= 7 * n + 7; i += 1) {
        const cand = addDays(from, i);
        if (!days.includes(cand.getDay())) continue;
        const weeks = Math.round((startOfWeek(cand) - base) / WEEK_MS);
        if (weeks % n === 0) return cand;
      }
      return addDays(from, 7 * n);
    }
    case "monthly":
      return addMonthsClamped(from, n, rec.anchorDay ?? from.getDate());
    case "yearly":
      return addMonthsClamped(from, 12 * n, rec.anchorDay ?? from.getDate());
  }
}

/** Skips every occurrence that already passed (an app closed for weeks must not replay them all). */
export function advancePast(dueAt: Date, rec: Recurrence, now: Date): Date {
  let cur = dueAt;
  for (let i = 0; i < 5000 && cur.getTime() <= now.getTime(); i += 1) {
    const next = nextOccurrence(cur, rec);
    if (next.getTime() <= cur.getTime()) break;
    cur = next;
  }
  return cur;
}

/** When the reminder should next alert: the snooze time if set, otherwise the due time. */
export function effectiveDue(r: Reminder): Date {
  return new Date(r.snoozedUntil ?? r.dueAt);
}

/** Marks done, or rolls a recurring reminder forward to its next future occurrence. */
export function completeReminder(r: Reminder, now: Date): Reminder {
  const updatedAt = now.toISOString();
  if (r.recurrence) {
    const next = advancePast(new Date(r.dueAt), r.recurrence, now);
    return { ...r, dueAt: next.toISOString(), snoozedUntil: undefined, lastNotifiedAt: undefined, state: "active", updatedAt };
  }
  return { ...r, state: "done", snoozedUntil: undefined, updatedAt };
}
