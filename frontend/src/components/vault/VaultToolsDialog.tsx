"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, FileKey, KeyRound, Settings2, ShieldAlert, Upload, X } from "lucide-react";
import { AUTOLOCK_CHOICES, CLIPBOARD_CHOICES, useVaultSession } from "@/lib/vault/VaultSessionContext";
import { MIN_MASTER_PASSWORD_LENGTH } from "@/lib/vault/core";
import { copySensitive } from "@/lib/platform/clipboard";
import type { ImportReport } from "@/lib/vault/worker/vaultService";
import { saveVaultTextFile, stamp } from "./backupFile";
import { QuickUnlockSection } from "./QuickUnlockSection";
import { btn, ErrorText, Field, inputClass, PasswordInput, Spinner, useVaultCopy, vaultErrorText } from "./ui";

function Section({ icon: Icon, title, children }: { icon: typeof Upload; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-slate-200 pt-4 first:border-t-0 first:pt-0 dark:border-slate-800">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-50">
        <Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The real <input type="file"> is visually hidden, so mirror its keyboard focus onto the visible label. */
const pickerFocus = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-600";

export function VaultToolsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = useVaultCopy();
  const s = useVaultSession();
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backupText, setBackupText] = useState<string | null>(null);
  const [backupPw, setBackupPw] = useState("");
  const [plainPw, setPlainPw] = useState("");
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [recoveryPw, setRecoveryPw] = useState("");
  const [newRecovery, setNewRecovery] = useState<string | null>(null);
  const [recoveryCopied, setRecoveryCopied] = useState(false);
  const [destroyPw, setDestroyPw] = useState("");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Results are announced at the top of the dialog; bring them into view.
  useEffect(() => {
    if (message || error) ref.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [message, error]);

  const reset = () => {
    setMessage(null);
    setError(null);
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    reset();
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      setError(vaultErrorText(err, c));
    } finally {
      setBusy(null);
    }
  };

  const report = (r: ImportReport) =>
    setMessage(c.importDone(r.added, r.updated, r.deleted, r.skipped.length) +
      (r.warnings.length ? ` (${r.warnings.length} ⚠)` : ""));

  const close = () => {
    setBackupPw("");
    setPlainPw("");
    setCurPw("");
    setNewPw("");
    setRecoveryPw("");
    setDestroyPw("");
    // A freshly issued Recovery Key must not linger in memory once the dialog is closed.
    setNewRecovery(null);
    setRecoveryCopied(false);
    setBackupText(null);
    reset();
    onClose();
  };

  return (
    <dialog
      ref={ref}
      onClose={close}
      aria-labelledby="vault-tools-title"
      className="m-auto w-[min(100%-2rem,40rem)] max-h-[min(100%-2rem,52rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
        <h2 id="vault-tools-title" className="text-base font-bold">{c.tools}</h2>
        <button type="button" onClick={close} aria-label={c.close} className={btn.icon}>
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div aria-live="polite" className="px-5 pt-4 empty:hidden">
        {message && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">{message}</p>}
        <ErrorText message={error} />
      </div>
      <div className="flex flex-col gap-5 p-5">

        <Section icon={Upload} title={c.importExport}>
          <label className={`${btn.secondary} ${pickerFocus} self-start`}>
            {busy === "csv" ? <Spinner /> : <Upload className="h-4 w-4" aria-hidden="true" />}
            {c.importCsv}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void run("csv", async () => report(await s.importCsv(await file.text())));
              }}
            />
          </label>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.importCsvHint}</p>

          <button
            type="button"
            className={`${btn.secondary} self-start`}
            disabled={busy !== null}
            onClick={() =>
              void run("backup", async () => {
                const out = await saveVaultTextFile(await s.exportBackup(), `formaknot-vault-${stamp()}.fkvault`, "application/json");
                if (out.status === "error") throw new Error(out.message ?? c.error);
              })
            }
          >
            {busy === "backup" ? <Spinner /> : <Download className="h-4 w-4" aria-hidden="true" />}
            {c.exportBackup}
          </button>

          <label className={`${btn.secondary} ${pickerFocus} self-start`}>
            <FileKey className="h-4 w-4" aria-hidden="true" />
            {c.importBackup}
            <input
              type="file"
              accept=".fkvault,application/json"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) setBackupText(await file.text());
              }}
            />
          </label>
          {backupText && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run("restore", async () => {
                  report(await s.importBackup(backupText, backupPw));
                  setBackupText(null);
                  setBackupPw("");
                });
              }}
            >
              <Field label={c.backupPassword}>
                {(id) => <PasswordInput id={id} value={backupPw} onChange={setBackupPw} autoFocus />}
              </Field>
              <button type="submit" disabled={!backupPw || busy !== null} className={`${btn.primary} self-start`}>
                {busy === "restore" && <Spinner />}
                {c.confirm}
              </button>
            </form>
          )}

          <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">{c.exportPlain}</p>
            <p className="text-xs text-amber-900/80 dark:text-amber-200/80">{c.exportPlainWarn}</p>
            <Field label={c.masterPassword}>
              {(id) => <PasswordInput id={id} value={plainPw} onChange={setPlainPw} />}
            </Field>
            <div className="flex flex-wrap gap-2">
              {(["csv", "env"] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  disabled={!plainPw || busy !== null}
                  className={btn.secondary}
                  onClick={() =>
                    void run(fmt, async () => {
                      const text = await s.exportPlain(plainPw, fmt);
                      setPlainPw("");
                      const out = await saveVaultTextFile(
                        text,
                        fmt === "csv" ? `formaknot-logins-${stamp()}.csv` : `formaknot-${stamp()}.env`,
                        fmt === "csv" ? "text/csv" : "text/plain"
                      );
                      if (out.status === "error") throw new Error(out.message ?? c.error);
                    })
                  }
                >
                  {busy === fmt ? <Spinner /> : <Download className="h-4 w-4" aria-hidden="true" />}
                  {fmt === "csv" ? c.exportCsv : c.exportEnv}
                </button>
              ))}
            </div>
          </div>
        </Section>

        <Section icon={KeyRound} title={c.security}>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newPw.normalize("NFC").length < MIN_MASTER_PASSWORD_LENGTH) return setError(c.passwordTooShort);
              void run("pw", async () => {
                await s.changePassword({ password: curPw }, newPw);
                setCurPw("");
                setNewPw("");
                setMessage(c.passwordChanged);
              });
            }}
          >
            <p className="text-sm font-semibold">{c.changePassword}</p>
            <Field label={c.currentPassword}>
              {(id) => <PasswordInput id={id} value={curPw} onChange={setCurPw} />}
            </Field>
            <Field label={c.newPassword} hint={c.passwordTooShort}>
              {(id) => <PasswordInput id={id} value={newPw} onChange={setNewPw} autoComplete="new-password" />}
            </Field>
            <button type="submit" disabled={!curPw || !newPw || busy !== null} className={`${btn.primary} self-start`}>
              {busy === "pw" && <Spinner />}
              {c.changePassword}
            </button>
          </form>

          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run("rk", async () => {
                setNewRecovery(await s.rotateRecovery(recoveryPw));
                setRecoveryPw("");
              });
            }}
          >
            <p className="text-sm font-semibold">{c.rotateRecovery}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{c.rotateRecoveryHint}</p>
            {newRecovery ? (
              <div className="flex flex-col gap-2" role="group" aria-label={c.rotateRecovery}>
                <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  {c.recoveryNewWarn}
                </p>
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center font-mono text-sm font-semibold tracking-wider dark:border-slate-700 dark:bg-slate-950">
                  {newRecovery}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={btn.secondary}
                    onClick={async () => {
                      await copySensitive(newRecovery, s.clipboardSeconds);
                      setRecoveryCopied(true);
                    }}
                  >
                    {recoveryCopied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                    {recoveryCopied ? c.copied(s.clipboardSeconds) : c.copyRecovery}
                  </button>
                  <button
                    type="button"
                    className={btn.primary}
                    onClick={() => {
                      setNewRecovery(null);
                      setRecoveryCopied(false);
                    }}
                  >
                    {c.recoverySavedDone}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <Field label={c.masterPassword}>
                  {(id) => <PasswordInput id={id} value={recoveryPw} onChange={setRecoveryPw} />}
                </Field>
                <button type="submit" disabled={!recoveryPw || busy !== null} className={`${btn.secondary} self-start`}>
                  {busy === "rk" && <Spinner />}
                  {c.rotateRecovery}
                </button>
              </>
            )}
          </form>
        </Section>

        <Section icon={Settings2} title={c.settings}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={c.autoLock}>
              {(id) => (
                <select id={id} value={s.autoLockMinutes} onChange={(e) => s.setAutoLockMinutes(Number(e.target.value))} className={inputClass}>
                  {AUTOLOCK_CHOICES.map((m) => <option key={m} value={m}>{m} {c.minutes}</option>)}
                </select>
              )}
            </Field>
            <Field label={c.clipboardClear}>
              {(id) => (
                <select id={id} value={s.clipboardSeconds} onChange={(e) => s.setClipboardSeconds(Number(e.target.value))} className={inputClass}>
                  {CLIPBOARD_CHOICES.map((n) => <option key={n} value={n}>{n} {c.seconds}</option>)}
                </select>
              )}
            </Field>
          </div>
          <QuickUnlockSection />
        </Section>

        <Section icon={ShieldAlert} title={c.dangerZone}>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run("destroy", async () => {
                await s.destroy(destroyPw);
                close();
              });
            }}
          >
            <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">{c.destroyVault}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{c.destroyWarn}</p>
            <Field label={c.masterPassword}>
              {(id) => <PasswordInput id={id} value={destroyPw} onChange={setDestroyPw} />}
            </Field>
            <button type="submit" disabled={!destroyPw || busy !== null} className={`${btn.danger} self-start`}>
              {busy === "destroy" && <Spinner />}
              {c.destroyVault}
            </button>
          </form>
        </Section>
      </div>
    </dialog>
  );
}
