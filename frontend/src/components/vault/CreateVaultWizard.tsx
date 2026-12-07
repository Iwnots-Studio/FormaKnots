"use client";

import { useState } from "react";
import { Check, Copy, Download, ShieldCheck } from "lucide-react";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";
import { VaultRpcError } from "@/lib/vault/worker/protocol";
import { copySensitive } from "@/lib/platform/clipboard";
import { MIN_MASTER_PASSWORD_LENGTH } from "@/lib/vault/core";
import { StrengthMeter } from "./StrengthMeter";
import { saveVaultTextFile, stamp } from "./backupFile";
import { btn, Card, ErrorText, Field, inputClass, PasswordInput, Spinner, useVaultCopy, vaultErrorText } from "./ui";

export function CreateVaultWizard({ onStart, onDone }: { onStart: () => void; onDone: () => void }) {
  const c = useVaultCopy();
  const { create, exportBackup, clipboardSeconds, refreshStatus } = useVaultSession();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const steps = [c.createStep1, c.createStep2, c.createStep3];
  const lastGroup = recoveryKey.split("-").pop() ?? "";

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw.normalize("NFC").length < MIN_MASTER_PASSWORD_LENGTH) return setError(c.passwordTooShort);
    if (pw !== pw2) return setError(c.passwordsDiffer);
    setBusy(true);
    onStart();
    try {
      setRecoveryKey(await create(pw));
      setPw("");
      setPw2("");
      setStep(2);
    } catch (err) {
      setError(vaultErrorText(err, c));
      onDone();
      // A stale tab (vault created elsewhere in the meantime) should flip to the unlock screen.
      if (err instanceof VaultRpcError && err.code === "exists") void refreshStatus().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const confirmRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirm.trim().toUpperCase() !== lastGroup) return setError(c.recoveryMismatch);
    setError(null);
    setRecoveryKey("");
    setStep(3);
  };

  const saveBackup = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await saveVaultTextFile(await exportBackup(), `formaknot-vault-${stamp()}.fkvault`, "application/json");
      if (out.status !== "cancelled" && out.status !== "error") setSaved(true);
      if (out.status === "error") setError(out.message ?? c.error);
    } catch (err) {
      setError(vaultErrorText(err, c));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mx-auto w-full max-w-lg">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">{c.createTitle}</h2>
      </div>

      <ol className="mb-5 grid grid-cols-3 gap-2" aria-label={c.createTitle}>
        {steps.map((label, i) => {
          const n = i + 1;
          const state = n < step ? "done" : n === step ? "current" : "todo";
          return (
            <li
              key={label}
              aria-current={state === "current" ? "step" : undefined}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                state === "current"
                  ? "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                  : state === "done"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : "border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400"
              }`}
            >
              <span className="font-mono">{state === "done" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : n}</span>
              <span className="truncate">{label}</span>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <form onSubmit={submitPassword} className="flex flex-col gap-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">{c.createIntro}</p>
          <Field label={c.masterPassword} hint={c.passwordTooShort}>
            {(id) => <PasswordInput id={id} value={pw} onChange={setPw} autoFocus autoComplete="new-password" />}
          </Field>
          <StrengthMeter password={pw} userInputs={["formaknot", "iwnots", "vault", "brankas"]} />
          <Field label={c.confirmPassword}>
            {(id) => <PasswordInput id={id} value={pw2} onChange={setPw2} autoComplete="new-password" />}
          </Field>
          <ErrorText message={error} />
          <button type="submit" disabled={busy || !pw || !pw2} className={btn.primary}>
            {busy && <Spinner />}
            {busy ? c.creating : c.next}
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={confirmRecovery} className="flex flex-col gap-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">{c.recoveryIntro}</p>
          <div className="grid grid-cols-4 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-sm font-semibold tracking-wider text-slate-900 sm:text-base dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
            {recoveryKey.split("-").map((g, i) => (
              <span key={i} className="text-center">{g}</span>
            ))}
          </div>
          <button
            type="button"
            className={btn.secondary}
            onClick={async () => {
              await copySensitive(recoveryKey, clipboardSeconds);
              setCopied(true);
            }}
          >
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? c.copied(clipboardSeconds) : c.copyRecovery}
          </button>
          <Field label={c.recoveryConfirm}>
            {(id) => (
              <input
                id={id}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                maxLength={4}
                autoComplete="off"
                spellCheck={false}
                className={`${inputClass} font-mono uppercase`}
              />
            )}
          </Field>
          <ErrorText message={error} />
          <button type="submit" disabled={confirm.trim().length !== 4} className={btn.primary}>
            {c.next}
          </button>
        </form>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">{c.backupIntro}</p>
          <button type="button" onClick={() => void saveBackup()} disabled={busy} className={btn.secondary}>
            {busy ? <Spinner /> : saved ? <Check className="h-4 w-4" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
            {c.downloadBackup}
          </button>
          <ErrorText message={error} />
          <button type="button" onClick={onDone} className={saved ? btn.primary : btn.secondary}>
            {saved ? c.finish : c.skipBackup}
          </button>
        </div>
      )}
    </Card>
  );
}
