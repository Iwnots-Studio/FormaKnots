"use client";

import { Bell } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { REMINDER_COPY } from "@/lib/reminders/copy";
import { useReminders } from "@/lib/reminders/RemindersProvider";

/** A dot, never a number: it signals "something needs you" without nagging. */
export function ReminderBell() {
  const { locale } = useAppPrefs();
  const c = REMINDER_COPY[locale];
  const { due, openDrawer, drawerOpen } = useReminders();
  const n = due.length;
  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-label={c.openLabel(n)}
      aria-haspopup="dialog"
      aria-expanded={drawerOpen}
      className="relative inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors duration-200 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      <Bell className="h-4 w-4" aria-hidden="true" />
      {n > 0 && (
        <span
          data-testid="reminder-dot"
          aria-hidden="true"
          className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
        />
      )}
    </button>
  );
}
