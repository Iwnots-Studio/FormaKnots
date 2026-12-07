"use client";

import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { localDayKey } from "@/lib/reminders/domain/quietHours";
import { REMINDER_COPY } from "@/lib/reminders/copy";
import { useReminders } from "@/lib/reminders/RemindersProvider";

const KEY = "formaknot_reminder_strip_hidden";

/** Level 1: one thin line on the home page. Can be hidden for the rest of the day. */
export function TodayStrip() {
  const { locale } = useAppPrefs();
  const c = REMINDER_COPY[locale];
  const { due, openDrawer } = useReminders();
  const [hiddenDay, setHiddenDay] = useState<string | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try { setHiddenDay(localStorage.getItem(KEY)); } catch { /* ignore */ }
    });
  }, []);

  const n = due.length;
  if (n === 0 || hiddenDay === localDayKey(new Date())) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40" data-testid="today-strip">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 sm:px-6 lg:px-8">
        <Bell className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
        <p className="min-w-0 flex-1 py-2 text-sm text-amber-900 dark:text-amber-100">
          {c.stripText(n)}
          <span aria-hidden="true"> · </span>
          <button
            type="button"
            onClick={openDrawer}
            className="inline-flex min-h-[44px] cursor-pointer items-center font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {c.stripView}
          </button>
        </p>
        <button
          type="button"
          aria-label={c.stripDismiss}
          onClick={() => {
            const k = localDayKey(new Date());
            setHiddenDay(k);
            try { localStorage.setItem(KEY, k); } catch { /* ignore */ }
          }}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-amber-800 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-amber-200 dark:hover:bg-amber-900/40"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
