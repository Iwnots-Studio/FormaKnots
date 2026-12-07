"use client";

import { useEffect, useState } from "react";
import { Fingerprint } from "lucide-react";
import { quickUnlockSupport, type QuickSupport } from "@/lib/platform/quickUnlock";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";
import { btn, ErrorText, Field, PasswordInput, Spinner, useVaultCopy, vaultErrorText } from "./ui";

/** Settings block: turn quick unlock (fingerprint / Windows Hello) on or off. Enabling needs the master password. */
export function QuickUnlockSection() {
  const c = useVaultCopy();
  const s = useVaultSession();
  const [support, setSupport] = useState<QuickSupport | "checking">("checking");
  const [status, setStatus] = useState<{ enrolled: boolean; expired: boolean } | null>(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => setStatus(await s.quickStatus());

  useEffect(() => {
    let alive = true;
    void quickUnlockSupport().then((v) => alive && setSupport(v));
    void s.quickStatus().then((v) => alive && setStatus(v)).catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (support === "checking") return null;

  const enable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw || busy) return;
    setBusy(true);
    setError(null);
    try {
      await s.enableQuick(pw);
      setPw("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error && "code" in err && (err as { code: string }).code === "quick_unavailable" ? c.quickSetupFailed : vaultErrorText(err, c));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setError(null);
    try {
      await s.disableQuick();
      await refresh();
    } catch (err) {
      setError(vaultErrorText(err, c));
    } finally {
      setBusy(false);
    }
  };

  const active = status?.enrolled && !status.expired;

  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <Fingerprint className="h-4 w-4 text-slate-500" aria-hidden="true" />
        {c.quickTitle}
      </p>
      <p className="text-xs text-slate-600 dark:text-slate-400">{c.quickHint}</p>
      {support === "unsupported" ? (
        <p className="text-xs text-slate-600 dark:text-slate-400">{c.quickUnsupported}</p>
      ) : active ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">{c.quickOn}</span>
          <button type="button" onClick={() => void disable()} disabled={busy} className={btn.secondary}>
            {busy && <Spinner />}
            {c.quickDisable}
          </button>
        </div>
      ) : (
        <form onSubmit={enable} className="flex flex-col gap-2">
          {status?.expired && <p className="text-xs text-slate-600 dark:text-slate-400">{c.quickExpired}</p>}
          <Field label={c.masterPassword} hint={c.quickNeedPassword}>
            {(id) => <PasswordInput id={id} value={pw} onChange={setPw} />}
          </Field>
          <button type="submit" disabled={!pw || busy} className={`${btn.secondary} self-start`}>
            {busy && <Spinner />}
            {c.quickEnable}
          </button>
        </form>
      )}
      <ErrorText message={error} />
    </div>
  );
}
