"use client";

import { useEffect, useState } from "react";
import { Fingerprint, KeyRound, Lock } from "lucide-react";
import { quickUnlockSupport } from "@/lib/platform/quickUnlock";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";
import { btn, Card, ErrorText, Field, inputClass, PasswordInput, Spinner, useVaultCopy, vaultErrorText } from "./ui";

export function UnlockCard() {
  const c = useVaultCopy();
  const { unlock, unlockWithQuick, quickStatus, resetPasswordWithRecovery, throttledUntil } = useVaultSession();
  const [quickReady, setQuickReady] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [mode, setMode] = useState<"password" | "recovery">("password");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!throttledUntil) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [throttledUntil]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [st, support] = await Promise.all([quickStatus(), quickUnlockSupport()]);
        if (alive) setQuickReady(st.enrolled && !st.expired && support === "available");
      } catch {
        /* the password path always works */
      }
    })();
    return () => {
      alive = false;
    };
  }, [quickStatus]);

  const quick = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await unlockWithQuick(c.quickPrompt);
    } catch (err) {
      setError(vaultErrorText(err, c));
      const st = await quickStatus().catch(() => null);
      if (st && (!st.enrolled || st.expired)) setQuickReady(false);
    } finally {
      setBusy(false);
    }
  };

  const waitSec = throttledUntil ? Math.ceil((throttledUntil - now) / 1000) : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value || busy || waitSec > 0) return;
    if (mode === "recovery" && newPassword.normalize("NFC").length < 10) {
      setError(c.passwordTooShort);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === "password") await unlock(value);
      else await resetPasswordWithRecovery(value, newPassword);
    } catch (err) {
      setError(vaultErrorText(err, c, mode));
      setValue("");
    } finally {
      if (mode === "recovery") setNewPassword("");
      setBusy(false);
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">{c.unlockTitle}</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">{c.unlockHint}</p>
          </div>
        </div>

        {mode === "password" && quickReady && (
          <button type="button" onClick={() => void quick()} disabled={busy} className={btn.secondary}>
            <Fingerprint className="h-4 w-4" aria-hidden="true" />
            {c.quickUnlockButton}
          </button>
        )}

        {mode === "password" ? (
          <Field label={c.masterPassword}>
            {(id) => <PasswordInput id={id} value={value} onChange={setValue} autoFocus />}
          </Field>
        ) : (
          <Field label={c.recoveryKey}>
            {(id) => (
              <input
                id={id}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                className={`${inputClass} font-mono uppercase`}
              />
            )}
          </Field>
        )}
        {mode === "recovery" && (
          <Field label={c.newPassword} hint={c.passwordTooShort}>
            {(id) => (
              <PasswordInput id={id} value={newPassword} onChange={setNewPassword} autoComplete="new-password" />
            )}
          </Field>
        )}

        <ErrorText message={waitSec > 0 ? c.throttled(waitSec) : error} />

        <button type="submit" disabled={!value || busy || waitSec > 0} className={btn.primary}>
          {busy ? <Spinner /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
          {busy ? c.unlocking : c.unlock}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode((m) => (m === "password" ? "recovery" : "password"));
            setValue("");
            setNewPassword("");
            setError(null);
          }}
          className="min-h-[44px] cursor-pointer text-sm font-semibold text-blue-700 hover:underline dark:text-blue-400"
        >
          {mode === "password" ? c.useRecovery : c.usePassword}
        </button>
        <p className="text-center text-xs text-slate-500 dark:text-slate-400">{c.lockedOnLeave}</p>
      </form>
    </Card>
  );
}
