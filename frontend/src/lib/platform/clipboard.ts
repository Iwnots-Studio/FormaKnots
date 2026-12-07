"use client";

/**
 * Copy a secret and clear it again after `clearAfterSec`. The clear only happens if the clipboard
 * still holds our value (when readable); if the platform forbids reading, we clear anyway — losing
 * an unrelated clipboard entry is the safer failure. The timer is module-level so it still fires
 * after the vault locks.
 */

let clearTimer: ReturnType<typeof setTimeout> | null = null;
let lastValue: string | null = null;

async function writeClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand("copy");
  } finally {
    area.value = "";
    area.remove();
  }
}

export async function copySensitive(text: string, clearAfterSec: number): Promise<void> {
  await writeClipboard(text);
  lastValue = text;
  if (clearTimer) clearTimeout(clearTimer);
  clearTimer = setTimeout(() => void clearIfOurs(), clearAfterSec * 1000);
}

async function clearIfOurs(): Promise<void> {
  clearTimer = null;
  if (lastValue === null) return;
  try {
    const current = await navigator.clipboard.readText();
    if (current !== lastValue) {
      lastValue = null;
      return;
    }
  } catch {
    // Reading is not permitted on this platform; clear unconditionally.
  }
  lastValue = null;
  try {
    await writeClipboard("");
  } catch {
    /* window not focused: nothing more we can do */
  }
}

export async function clearSensitiveClipboardNow(): Promise<void> {
  if (clearTimer) clearTimeout(clearTimer);
  await clearIfOurs();
}
