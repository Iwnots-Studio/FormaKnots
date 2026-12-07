"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import type { AuditFinding } from "@/lib/vault/domain/audit";
import {
  getNotifPermission,
  replaceScheduledNotices,
  requestNotifPermission,
  showNotificationNow,
  supportsBackgroundDelivery,
  type NotifPermission,
} from "@/lib/platform/notifications";
import { completeReminder } from "./domain/recurrence";
import { planTick } from "./domain/escalation";
import { planScheduleAhead } from "./domain/schedule";
import { localDayKey } from "./domain/quietHours";
import { planVaultSync } from "./domain/vaultReminders";
import { DEFAULT_PREFS, type Recurrence, type Reminder, type ReminderPriority, type ReminderPrefs } from "./domain/types";
import { idbReminderRepository as repo, loadMeta, loadPrefs, saveMeta, savePrefs } from "./idbReminderRepository";

export interface ReminderDraft {
  title: string;
  note?: string;
  dueAt: string;
  recurrence?: Recurrence;
  priority: ReminderPriority;
}

interface ToastState {
  id: number;
  text: string;
}

interface RemindersValue {
  loaded: boolean;
  storageError: boolean;
  reminders: Reminder[];
  due: Reminder[];
  prefs: ReminderPrefs;
  osPermission: NotifPermission;
  backgroundDelivery: boolean;
  drawerOpen: boolean;
  editor: { open: boolean; reminder?: Reminder };
  toast: ToastState | null;
  openDrawer(): void;
  /** `navigating: true` when the close is caused by following a link (do not fight the router with history.back()). */
  closeDrawer(opts?: { navigating?: boolean }): void;
  openEditor(r?: Reminder): void;
  closeEditor(): void;
  dismissToast(): void;
  save(draft: ReminderDraft, existingId?: string): Promise<void>;
  complete(id: string): Promise<void>;
  reopen(id: string): Promise<void>;
  snooze(id: string, until: Date): Promise<void>;
  remove(id: string): Promise<void>;
  clearDone(): Promise<void>;
  setPrefs(p: Partial<ReminderPrefs>): void;
  setOsNotifications(on: boolean): Promise<NotifPermission>;
  syncVault(findings: AuditFinding[]): Promise<void>;
}

const Ctx = createContext<RemindersValue | null>(null);
const TICK_MS = 60_000;
const CHANNEL = "formaknot-reminders";

export function useReminders(): RemindersValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useReminders must be used inside <RemindersProvider>");
  return v;
}

export function RemindersProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useAppPrefs();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [prefs, setPrefsState] = useState<ReminderPrefs>(DEFAULT_PREFS);
  const [osPermission, setOsPermission] = useState<NotifPermission>("default");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef(false);
  // The drawer owns one history entry so the browser/Android Back button closes it instead of leaving the page.
  const showDrawer = useCallback(() => {
    if (drawerRef.current) return;
    drawerRef.current = true;
    setDrawerOpen(true);
    try { window.history.pushState({ ...(window.history.state ?? {}), fkDrawer: true }, ""); } catch { /* ignore */ }
  }, []);
  const hideDrawer = useCallback((navigating = false) => {
    if (!drawerRef.current) return;
    drawerRef.current = false;
    setDrawerOpen(false);
    if (!navigating && window.history.state?.fkDrawer) {
      try { window.history.back(); } catch { /* ignore */ }
    }
  }, []);
  useEffect(() => {
    const onPop = () => {
      if (!drawerRef.current) return;
      drawerRef.current = false;
      setDrawerOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [editor, setEditor] = useState<{ open: boolean; reminder?: Reminder }>({ open: false });
  const [toast, setToast] = useState<ToastState | null>(null);
  const [due, setDue] = useState<Reminder[]>([]);

  const remindersRef = useRef<Reminder[]>([]);
  const prefsRef = useRef(prefs);
  const permRef = useRef(osPermission);
  const localeRef = useRef(locale);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const toastSeq = useRef(0);
  const ticking = useRef(false);

  useEffect(() => { prefsRef.current = prefs; }, [prefs]);
  useEffect(() => { permRef.current = osPermission; }, [osPermission]);
  useEffect(() => { localeRef.current = locale; }, [locale]);

  const announce = useCallback(() => {
    try { channelRef.current?.postMessage("changed"); } catch { /* ignore */ }
  }, []);

  const load = useCallback(async () => {
    try {
      const list = await repo.list();
      remindersRef.current = list;
      setReminders(list);
      setStorageError(false);
    } catch {
      setStorageError(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  const tick = useCallback(async () => {
    if (ticking.current) return;
    ticking.current = true;
    try {
      const now = new Date();
      const meta = loadMeta();
      const today = localDayKey(now);
      const notifiedToday = meta.notifiedDay === today ? meta.notifiedCount : 0;
      const p = prefsRef.current;
      const res = planTick({
        reminders: remindersRef.current,
        now,
        prefs: p,
        appVisible: typeof document === "undefined" ? true : document.visibilityState === "visible",
        osCapable: permRef.current === "granted",
        locale: localeRef.current,
        notifiedToday,
        digestSentOn: meta.digestSentOn,
      });
      setDue(res.due);
      if (res.toast) setToast({ id: (toastSeq.current += 1), text: res.toast.text });
      let sent = 0;
      if (res.notice) { await showNotificationNow({ ...res.notice }); sent += 1; }
      if (res.digest) { await showNotificationNow({ ...res.digest, quiet: true }); sent += 1; }
      if (sent > 0 || res.digest) {
        saveMeta({ notifiedDay: today, notifiedCount: notifiedToday + sent, digestSentOn: res.digest ? today : meta.digestSentOn });
      }
      if (res.markNotified.length > 0) {
        const stamp = now.toISOString();
        const marked = remindersRef.current.map((r) => (res.markNotified.includes(r.id) ? { ...r, lastNotifiedAt: stamp } : r));
        remindersRef.current = marked;
        setReminders(marked);
        try { await repo.putMany(marked.filter((r) => res.markNotified.includes(r.id))); } catch { setStorageError(true); }
      }
    } finally {
      ticking.current = false;
    }
  }, []);

  // initial load, preferences, permission, cross-tab sync
  useEffect(() => {
    queueMicrotask(() => {
      setPrefsState(loadPrefs());
      void getNotifPermission().then(setOsPermission);
      void load();
    });
    try {
      channelRef.current = new BroadcastChannel(CHANNEL);
      channelRef.current.onmessage = () => void load();
    } catch { /* BroadcastChannel unavailable */ }
    const onChanged = () => void load();
    window.addEventListener("formaknot:reminders-changed", onChanged);
    const openDrawerEvt = () => showDrawer();
    const newEvt = () => { showDrawer(); setEditor({ open: true }); };
    window.addEventListener("formaknot:open-reminders", openDrawerEvt);
    window.addEventListener("formaknot:new-reminder", newEvt);
    return () => {
      channelRef.current?.close();
      window.removeEventListener("formaknot:reminders-changed", onChanged);
      window.removeEventListener("formaknot:open-reminders", openDrawerEvt);
      window.removeEventListener("formaknot:new-reminder", newEvt);
    };
  }, [load, showDrawer]);

  // tick loop: on data change, every minute, and when the app is shown again (catch-up)
  useEffect(() => {
    if (!loaded) return;
    void tick();
    const id = window.setInterval(() => void tick(), TICK_MS);
    const onVis = () => void tick();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    window.addEventListener("online", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
      window.removeEventListener("online", onVis);
    };
  }, [loaded, reminders, prefs, osPermission, locale, tick]);

  // Android: keep OS alarms in step so reminders can fire while the app is closed
  useEffect(() => {
    if (!loaded || !supportsBackgroundDelivery()) return;
    const notices = prefs.osNotifications && osPermission === "granted" ? planScheduleAhead(reminders, new Date(), prefs, locale) : [];
    void replaceScheduledNotices(notices);
  }, [loaded, reminders, prefs, osPermission, locale]);

  const commit = useCallback(async (next: Reminder[], write: () => Promise<void>) => {
    remindersRef.current = next;
    setReminders(next);
    try {
      await write();
      setStorageError(false);
      announce();
    } catch (e) {
      setStorageError(true);
      throw e;
    }
  }, [announce]);

  const save = useCallback(async (draft: ReminderDraft, existingId?: string) => {
    const now = new Date().toISOString();
    const prev = existingId ? remindersRef.current.find((r) => r.id === existingId) : undefined;
    const base: Reminder = prev
      ? { ...prev, ...draft, state: "active", snoozedUntil: undefined, lastNotifiedAt: undefined, updatedAt: now }
      : { id: crypto.randomUUID(), ...draft, state: "active", source: "manual", createdAt: now, updatedAt: now };
    const next = prev ? remindersRef.current.map((r) => (r.id === base.id ? base : r)) : [...remindersRef.current, base];
    await commit(next, () => repo.put(base));
  }, [commit]);

  const patch = useCallback(async (id: string, fn: (r: Reminder) => Reminder) => {
    const cur = remindersRef.current.find((r) => r.id === id);
    if (!cur) return;
    const updated = fn(cur);
    await commit(remindersRef.current.map((r) => (r.id === id ? updated : r)), () => repo.put(updated));
  }, [commit]);

  const complete = useCallback((id: string) => patch(id, (r) => completeReminder(r, new Date())), [patch]);
  const reopen = useCallback((id: string) => patch(id, (r) => ({ ...r, state: "active", lastNotifiedAt: undefined, updatedAt: new Date().toISOString() })), [patch]);
  const snooze = useCallback((id: string, until: Date) => patch(id, (r) => ({ ...r, snoozedUntil: until.toISOString(), lastNotifiedAt: undefined, updatedAt: new Date().toISOString() })), [patch]);
  const remove = useCallback(async (id: string) => {
    await commit(remindersRef.current.filter((r) => r.id !== id), () => repo.remove(id));
  }, [commit]);
  const clearDone = useCallback(async () => {
    const ids = remindersRef.current.filter((r) => r.state === "done").map((r) => r.id);
    if (ids.length === 0) return;
    await commit(remindersRef.current.filter((r) => r.state !== "done"), () => repo.removeMany(ids));
  }, [commit]);

  const setPrefs = useCallback((p: Partial<ReminderPrefs>) => {
    setPrefsState((cur) => {
      const next = { ...cur, ...p };
      savePrefs(next);
      return next;
    });
  }, []);

  const setOsNotifications = useCallback(async (on: boolean): Promise<NotifPermission> => {
    if (!on) { setPrefs({ osNotifications: false }); return permRef.current; }
    const perm = await requestNotifPermission();
    setOsPermission(perm);
    setPrefs({ osNotifications: perm === "granted" });
    return perm;
  }, [setPrefs]);

  const syncVault = useCallback(async (findings: AuditFinding[]) => {
    try {
      const plan = planVaultSync(findings, remindersRef.current, new Date());
      if (plan.upserts.length === 0 && plan.removeIds.length === 0) return;
      await repo.putMany(plan.upserts);
      await repo.removeMany(plan.removeIds);
      await load();
      announce();
    } catch {
      setStorageError(true);
    }
  }, [load, announce]);

  const value = useMemo<RemindersValue>(
    () => ({
      loaded, storageError, reminders, due, prefs, osPermission, backgroundDelivery: supportsBackgroundDelivery(),
      drawerOpen, editor, toast,
      openDrawer: showDrawer,
      closeDrawer: (opts) => hideDrawer(opts?.navigating === true),
      openEditor: (r) => setEditor({ open: true, reminder: r }),
      closeEditor: () => setEditor({ open: false }),
      dismissToast: () => setToast(null),
      save, complete, reopen, snooze, remove, clearDone, setPrefs, setOsNotifications, syncVault,
    }),
    [loaded, storageError, reminders, due, prefs, osPermission, drawerOpen, editor, toast, showDrawer, hideDrawer, save, complete, reopen, snooze, remove, clearDone, setPrefs, setOsNotifications, syncVault]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
