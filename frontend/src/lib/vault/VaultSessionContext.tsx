"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { onAppBackgroundChange } from "@/lib/platform/appLifecycle";
import { clearQuickKey, openQuickKey, quickFailuresExceeded, sealQuickKey } from "@/lib/platform/quickUnlock";
import type { NewAttachment } from "./domain/attachments";
import type { AuditFinding } from "./domain/audit";
import type { ItemDraft, ItemSummary, SecretField, VaultItem } from "./domain/types";
import { isVaultSupported } from "./featureFlag";
import { IdleLockTimer } from "./idleLock";
import { VaultClient } from "./worker/client";
import { VaultRpcError } from "./worker/protocol";
import type { ImportReport, UnlockResult } from "./worker/vaultService";

export type VaultPhase = "unsupported" | "checking" | "none" | "locked" | "unlocked";

const AUTOLOCK_KEY = "formaknot_vault_autolock_min";
const CLIPBOARD_KEY = "formaknot_vault_clipboard_sec";
export const AUTOLOCK_CHOICES = [1, 5, 15, 30] as const;
export const CLIPBOARD_CHOICES = [15, 30, 60, 90] as const;
/** How long the app may sit in the background/hidden before locking. */
const BACKGROUND_GRACE_MS = 60_000;
/** Soft throttle after repeated wrong passwords (UX only — Argon2id is the real defence). */
const FAILURE_FREE_ATTEMPTS = 5;

function readNumber(key: string, allowed: readonly number[], fallback: number): number {
  try {
    const v = Number(localStorage.getItem(key));
    return allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

interface VaultSessionValue {
  phase: VaultPhase;
  summaries: ItemSummary[];
  findings: AuditFinding[];
  corruptIds: string[];
  autoLockMinutes: number;
  clipboardSeconds: number;
  /** Epoch ms when the vault will auto-lock (null while locked). */
  lockDeadline: number | null;
  /** Epoch ms until which unlock attempts are throttled. */
  throttledUntil: number | null;
  setAutoLockMinutes: (m: number) => void;
  setClipboardSeconds: (s: number) => void;
  refreshStatus: () => Promise<void>;
  create: (password: string) => Promise<string>;
  unlock: (password: string) => Promise<void>;
  unlockWithRecovery: (recoveryKey: string) => Promise<void>;
  /** Forgot password: Recovery Key + new master password, applied atomically before unlocking. */
  resetPasswordWithRecovery: (recoveryKey: string, newPassword: string) => Promise<void>;
  lock: () => void;
  touch: () => void;
  /** Works while locked. */
  quickStatus: () => Promise<{ enrolled: boolean; expired: boolean; enrolledAt?: string }>;
  /** Master password required. Throws VaultRpcError("quick_unavailable") when this device cannot seal the key. */
  enableQuick: (password: string) => Promise<void>;
  disableQuick: () => Promise<void>;
  /** Prompts for fingerprint / Windows Hello. Throws VaultRpcError("quick_unavailable") when it did not work. */
  unlockWithQuick: (reason: string) => Promise<void>;
  /** `added`: new images to encrypt and attach; `draft.attachments` lists the existing ones to keep. */
  upsert: (draft: ItemDraft, added?: NewAttachment[]) => Promise<ItemSummary>;
  remove: (id: string) => Promise<void>;
  markRotated: (id: string) => Promise<void>;
  getSecret: (id: string, field: SecretField) => Promise<string>;
  getItem: (id: string) => Promise<VaultItem>;
  /** One decrypted image (explicit user action: the item is open). */
  getAttachment: (attachmentId: string) => Promise<{ name: string; mime: string; bytes: Uint8Array }>;
  totp: (id: string) => Promise<{ code: string; secondsRemaining: number; period: number } | null>;
  changePassword: (proof: { password: string } | { recoveryKey: string }, next: string) => Promise<void>;
  rotateRecovery: (password: string) => Promise<string>;
  exportBackup: () => Promise<string>;
  importBackup: (text: string, password: string) => Promise<ImportReport>;
  importCsv: (text: string) => Promise<ImportReport>;
  exportPlain: (password: string, format: "csv" | "env") => Promise<string>;
  destroy: (password: string) => Promise<void>;
}

const VaultSessionContext = createContext<VaultSessionValue | null>(null);

export function VaultSessionProvider({ children }: { children: React.ReactNode }) {
  const clientRef = useRef<VaultClient | null>(null);
  const timerRef = useRef<IdleLockTimer | null>(null);
  const failuresRef = useRef(0);
  const [phase, setPhase] = useState<VaultPhase>("checking");
  const [summaries, setSummaries] = useState<ItemSummary[]>([]);
  const [findings, setFindings] = useState<AuditFinding[]>([]);
  const [corruptIds, setCorruptIds] = useState<string[]>([]);
  const [autoLockMinutes, setAutoLockState] = useState(5);
  const [clipboardSeconds, setClipboardState] = useState(30);
  const [lockDeadline, setLockDeadline] = useState<number | null>(null);
  const [throttledUntil, setThrottledUntil] = useState<number | null>(null);

  const client = useCallback(() => {
    if (!clientRef.current) clientRef.current = new VaultClient();
    return clientRef.current;
  }, []);

  const clearState = useCallback(() => {
    setSummaries([]);
    setFindings([]);
    setCorruptIds([]);
    setLockDeadline(null);
  }, []);

  const lock = useCallback(() => {
    timerRef.current?.cancel();
    clientRef.current?.terminate();
    clientRef.current = null;
    clearState();
    setPhase((p) => (p === "unlocked" ? "locked" : p));
  }, [clearState]);

  const touch = useCallback(() => {
    if (!timerRef.current || phase !== "unlocked") return;
    timerRef.current.touch();
    const remaining = timerRef.current.remainingMs();
    setLockDeadline(remaining === null ? null : Date.now() + remaining);
  }, [phase]);

  const refreshStatus = useCallback(async () => {
    if (!isVaultSupported()) {
      setPhase("unsupported");
      return;
    }
    const status = await client().call("status");
    setPhase(status.unlocked ? "unlocked" : status.exists ? "locked" : "none");
  }, [client]);

  // Settings + initial status.
  useEffect(() => {
    queueMicrotask(() => {
      setAutoLockState(readNumber(AUTOLOCK_KEY, AUTOLOCK_CHOICES, 5));
      setClipboardState(readNumber(CLIPBOARD_KEY, CLIPBOARD_CHOICES, 30));
      void refreshStatus().catch(() => setPhase("unsupported"));
    });
  }, [refreshStatus]);

  // Idle timer lifecycle.
  useEffect(() => {
    timerRef.current = new IdleLockTimer(autoLockMinutes * 60_000, lock);
    return () => timerRef.current?.cancel();
  }, [autoLockMinutes, lock]);

  // Activity + background listeners only while unlocked.
  useEffect(() => {
    if (phase !== "unlocked") return;
    touch();
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last > 5_000) {
        last = now;
        touch();
      }
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const offBackground = onAppBackgroundChange((bg) => {
      if (bg) {
        timerRef.current?.lockWithin(BACKGROUND_GRACE_MS);
        const remaining = timerRef.current?.remainingMs();
        setLockDeadline(remaining == null ? null : Date.now() + remaining);
      } else {
        touch();
      }
    });
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      offBackground();
    };
  }, [phase, touch]);

  // Lock when the page is being torn down (best effort).
  useEffect(() => {
    const onHide = () => lock();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [lock]);

  const applyUnlock = useCallback((r: UnlockResult) => {
    failuresRef.current = 0;
    setThrottledUntil(null);
    setSummaries(r.summaries);
    setFindings(r.findings);
    setCorruptIds(r.corruptIds);
    setPhase("unlocked");
  }, []);

  const guardThrottle = useCallback(() => {
    if (throttledUntil && Date.now() < throttledUntil) {
      throw new VaultRpcError("locked", "Too many attempts. Please wait a moment.");
    }
  }, [throttledUntil]);

  const registerFailure = useCallback((err: unknown) => {
    if (err instanceof VaultRpcError && err.code === "wrong_key") {
      failuresRef.current += 1;
      const extra = failuresRef.current - FAILURE_FREE_ATTEMPTS;
      if (extra > 0) setThrottledUntil(Date.now() + Math.min(300_000, 2 ** extra * 1_000));
    }
    throw err;
  }, []);

  const refreshLists = useCallback(async () => {
    const c = client();
    const [list, audit] = await Promise.all([c.call("list"), c.call("audit")]);
    setSummaries(list);
    setFindings(audit);
  }, [client]);

  // These are used as effect dependencies by the UI (item editor, TOTP, unlock screen). They must keep the
  // same identity across renders, or every activity tick (which updates lockDeadline) re-runs those effects
  // and, for the editor, reloads the saved item over what the user is typing.
  const getSecret = useCallback((id: string, field: SecretField) => client().call("getSecret", id, field), [client]);
  const getItem = useCallback((id: string) => client().call("getItem", id), [client]);
  const getAttachment = useCallback((attachmentId: string) => client().call("getAttachment", attachmentId), [client]);
  const totp = useCallback((id: string) => client().call("totp", id), [client]);
  const quickStatus = useCallback(() => client().call("quickStatus"), [client]);

  const value = useMemo<VaultSessionValue>(
    () => ({
      phase,
      summaries,
      findings,
      corruptIds,
      autoLockMinutes,
      clipboardSeconds,
      lockDeadline,
      throttledUntil,
      setAutoLockMinutes: (m) => {
        setAutoLockState(m);
        try {
          localStorage.setItem(AUTOLOCK_KEY, String(m));
        } catch {
          /* storage unavailable */
        }
      },
      setClipboardSeconds: (s) => {
        setClipboardState(s);
        try {
          localStorage.setItem(CLIPBOARD_KEY, String(s));
        } catch {
          /* storage unavailable */
        }
      },
      refreshStatus,
      create: async (password) => {
        const r = await client().call("create", password);
        applyUnlock(r);
        return r.recoveryKey;
      },
      unlock: async (password) => {
        guardThrottle();
        try {
          applyUnlock(await client().call("unlock", password));
        } catch (err) {
          registerFailure(err);
        }
      },
      unlockWithRecovery: async (recoveryKey) => {
        guardThrottle();
        try {
          applyUnlock(await client().call("unlockWithRecovery", recoveryKey));
        } catch (err) {
          registerFailure(err);
        }
      },
      resetPasswordWithRecovery: async (recoveryKey, newPassword) => {
        guardThrottle();
        try {
          applyUnlock(await client().call("resetPasswordWithRecovery", recoveryKey, newPassword));
          await clearQuickKey();
        } catch (err) {
          registerFailure(err);
        }
      },
      lock,
      touch,
      quickStatus,
      enableQuick: async (password) => {
        const key = await client().call("enrollQuick", password);
        if (!(await sealQuickKey(key))) {
          await client().call("revokeQuick");
          throw new VaultRpcError("quick_unavailable", "This device could not set up quick unlock.");
        }
      },
      disableQuick: async () => {
        await client().call("revokeQuick");
        await clearQuickKey();
      },
      unlockWithQuick: async (reason) => {
        const revoke = async () => {
          await client().call("revokeQuick").catch(() => undefined);
          await clearQuickKey();
        };
        const key = await openQuickKey(reason);
        if (!key) {
          if (quickFailuresExceeded()) await revoke();
          throw new VaultRpcError("quick_unavailable", "Quick unlock did not succeed.");
        }
        try {
          applyUnlock(await client().call("unlockWithQuick", key));
        } catch (err) {
          if (err instanceof VaultRpcError && err.code === "quick_unavailable") await revoke();
          throw err;
        }
      },
      upsert: async (draft, added = []) => {
        const s = await client().call("upsert", draft, added);
        await refreshLists();
        return s;
      },
      remove: async (id) => {
        await client().call("remove", id);
        await refreshLists();
      },
      markRotated: async (id) => {
        await client().call("markRotated", id);
        await refreshLists();
      },
      getSecret,
      getItem,
      getAttachment,
      totp,
      changePassword: async (proof, next) => {
        await client().call("changePassword", proof, next);
        await clearQuickKey(); // the worker revoked the quick wrap; drop the sealed key too
      },
      rotateRecovery: (password) => client().call("rotateRecovery", password),
      exportBackup: () => client().call("exportBackup"),
      importBackup: async (text, password) => {
        const r = await client().call("importBackup", text, password);
        await refreshLists();
        return r;
      },
      importCsv: async (text) => {
        const r = await client().call("importCsv", text);
        await refreshLists();
        return r;
      },
      exportPlain: (password, format) => client().call("exportPlain", password, format),
      destroy: async (password) => {
        await client().call("destroy", password);
        await clearQuickKey();
        timerRef.current?.cancel();
        clientRef.current?.terminate();
        clientRef.current = null;
        clearState();
        setPhase("none");
      },
    }),
    [phase, summaries, findings, corruptIds, autoLockMinutes, clipboardSeconds, lockDeadline, throttledUntil,
      refreshStatus, client, getSecret, getItem, getAttachment, totp, quickStatus, applyUnlock, guardThrottle, registerFailure, lock, touch, refreshLists, clearState]
  );

  return <VaultSessionContext.Provider value={value}>{children}</VaultSessionContext.Provider>;
}

export function useVaultSession(): VaultSessionValue {
  const ctx = useContext(VaultSessionContext);
  if (!ctx) throw new Error("useVaultSession must be used inside <VaultSessionProvider>.");
  return ctx;
}
