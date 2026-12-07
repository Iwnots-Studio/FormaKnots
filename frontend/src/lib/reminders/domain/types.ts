import type { FindingType } from "@/lib/vault/domain/audit";

export type ReminderPriority = "quiet" | "normal" | "important";
export type ReminderState = "active" | "done";

export interface Recurrence {
  freq: "daily" | "weekly" | "monthly" | "yearly";
  /** Every N days/weeks/months/years (>= 1). */
  interval: number;
  /** Weekly only: 0 = Sunday … 6 = Saturday. */
  byWeekday?: readonly number[];
  /** Monthly/yearly: original day of month, so Jan 31 → Feb 28 → Mar 31. */
  anchorDay?: number;
}

export interface Reminder {
  id: string;
  /** Empty for source "vault": the text is generic and derived from `vaultType` (never names a service). */
  title: string;
  note?: string;
  /** ISO timestamp. Wall-clock arithmetic uses the device's local time zone. */
  dueAt: string;
  recurrence?: Recurrence;
  priority: ReminderPriority;
  state: ReminderState;
  snoozedUntil?: string;
  source: "manual" | "vault";
  vaultType?: FindingType;
  /** Random vault item id (UUID); reveals nothing about the item. */
  linkedItemId?: string;
  createdAt: string;
  updatedAt: string;
  lastNotifiedAt?: string;
}

export interface ReminderPrefs {
  quietStart: string; // "HH:MM"; equal start and end disables quiet hours
  quietEnd: string;
  digestTime: string;
  dailyCap: number;
  osNotifications: boolean;
  importantBypassQuiet: boolean;
}

export const DEFAULT_PREFS: ReminderPrefs = {
  quietStart: "22:00",
  quietEnd: "07:00",
  digestTime: "09:00",
  dailyCap: 3,
  osNotifications: false,
  importantBypassQuiet: false,
};

export type Locale = "id" | "en";
