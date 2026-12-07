"use client";

import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { REMINDER_COPY } from "@/lib/reminders/copy";
import { useReminders } from "@/lib/reminders/RemindersProvider";
import { Toast } from "@/components/shared/Toast";
import { ReminderDrawer } from "./ReminderDrawer";
import { ReminderEditor } from "./ReminderEditor";

/** Mounted once in the root layout: drawer, editor dialog and the toast region. */
export function RemindersHost() {
  const { locale } = useAppPrefs();
  const c = REMINDER_COPY[locale];
  const { toast, dismissToast, openDrawer, drawerOpen } = useReminders();
  return (
    <>
      <ReminderDrawer />
      <ReminderEditor />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[55] flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:justify-end sm:px-4">
        {toast && !drawerOpen && (
          <Toast
            id={toast.id}
            text={toast.text}
            actionLabel={c.toastView}
            dismissLabel={c.toastDismiss}
            onAction={() => { dismissToast(); openDrawer(); }}
            onDismiss={dismissToast}
          />
        )}
      </div>
    </>
  );
}
