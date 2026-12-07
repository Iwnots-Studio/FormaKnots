import { getPlatformKind } from "@/lib/platform/runtime";
import type { ScheduledNotice } from "@/lib/reminders/domain/schedule";

/**
 * Notification port. Web and Tauri use the Notification API (works only while the app runs);
 * Capacitor (Android) uses @capacitor/local-notifications through the injected bridge, so alarms
 * can fire while the app is closed. Nothing here ever touches the network.
 */

export type NotifPermission = "granted" | "denied" | "default" | "unsupported";

interface LocalNotificationsPlugin {
  checkPermissions(): Promise<{ display: string }>;
  requestPermissions(): Promise<{ display: string }>;
  schedule(o: { notifications: Array<Record<string, unknown>> }): Promise<unknown>;
  getPending(): Promise<{ notifications: Array<{ id: number }> }>;
  cancel(o: { notifications: Array<{ id: number }> }): Promise<unknown>;
  createChannel?(c: Record<string, unknown>): Promise<unknown>;
}

function capPlugin(): LocalNotificationsPlugin | null {
  if (typeof window === "undefined" || getPlatformKind() !== "capacitor") return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
  return (cap?.Plugins?.LocalNotifications as LocalNotificationsPlugin | undefined) ?? null;
}

function mapPerm(p: string | undefined): NotifPermission {
  if (p === "granted") return "granted";
  if (p === "denied") return "denied";
  return "default";
}

export function supportsBackgroundDelivery(): boolean {
  return capPlugin() !== null;
}

export async function getNotifPermission(): Promise<NotifPermission> {
  try {
    const cap = capPlugin();
    if (cap) return mapPerm((await cap.checkPermissions()).display);
    if (typeof Notification === "undefined") return "unsupported";
    return mapPerm(Notification.permission);
  } catch {
    return "unsupported";
  }
}

/** Must be called from a user gesture (the settings toggle), never on page load. */
export async function requestNotifPermission(): Promise<NotifPermission> {
  try {
    const cap = capPlugin();
    if (cap) return mapPerm((await cap.requestPermissions()).display);
    if (typeof Notification === "undefined") return "unsupported";
    return mapPerm(await Notification.requestPermission());
  } catch {
    return "unsupported";
  }
}

function hashId(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2_000_000_000;
}

export async function showNotificationNow(n: { title: string; body: string; tag: string; quiet?: boolean }): Promise<void> {
  try {
    const cap = capPlugin();
    if (cap) {
      await cap.schedule({
        notifications: [{ id: hashId(`now:${n.tag}:${Date.now()}`), title: n.title, body: n.body, schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true }, channelId: n.quiet ? "reminders_quiet" : "reminders_important" }],
      });
      return;
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(n.title, { body: n.body, tag: n.tag, silent: n.quiet ?? false });
    }
  } catch {
    /* a failed notification must never break the app */
  }
}

/** Replaces every pending alarm with the planned ones. No-op where background delivery is unavailable. */
export async function replaceScheduledNotices(notices: ScheduledNotice[]): Promise<void> {
  const cap = capPlugin();
  if (!cap) return;
  try {
    await cap.createChannel?.({ id: "reminders_quiet", name: "Pengingat tenang", importance: 2, visibility: 0 });
    await cap.createChannel?.({ id: "reminders_important", name: "Pengingat penting", importance: 3, visibility: 0 });
    const pending = await cap.getPending();
    if (pending.notifications.length > 0) await cap.cancel({ notifications: pending.notifications.map((p) => ({ id: p.id })) });
    if (notices.length === 0) return;
    await cap.schedule({
      notifications: notices.map((n) => ({
        id: hashId(n.key),
        title: n.title,
        body: n.body,
        schedule: { at: n.at, allowWhileIdle: true },
        channelId: n.channel === "important" ? "reminders_important" : "reminders_quiet",
      })),
    });
  } catch {
    /* ignore: in-app reminders still work */
  }
}
