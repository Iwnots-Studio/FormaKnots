/** When the reminder preferences were last changed on this device (used only by sync, last-writer-wins). */
const KEY = "formaknot_reminder_prefs_ts";

export function readPrefsTs(): string | null {
  try {
    const v = localStorage.getItem(KEY);
    return v && !Number.isNaN(Date.parse(v)) ? v : null;
  } catch {
    return null;
  }
}

export function writePrefsTs(iso: string = new Date().toISOString()): void {
  try {
    localStorage.setItem(KEY, iso);
  } catch {
    /* ignore */
  }
}
