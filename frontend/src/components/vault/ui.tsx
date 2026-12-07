"use client";

import React, { useId, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { VaultRpcError } from "@/lib/vault/worker/protocol";
import { VAULT_COPY, type VaultCopy } from "./vaultCopy";

export function useVaultCopy(): VaultCopy {
  const { locale } = useAppPrefs();
  return VAULT_COPY[locale];
}

export function vaultErrorText(err: unknown, c: VaultCopy, mode: "password" | "recovery" = "password"): string {
  if (err instanceof VaultRpcError) {
    if (err.code === "wrong_key") return mode === "recovery" ? c.wrongRecovery : c.wrongPassword;
    if (err.code === "wrong_password") return c.wrongPassword;
    if (err.code === "validation") return c.validation(err.field, err.reason, err.limit);
    if (err.code === "exists") return c.errExists;
    if (err.code === "locked") return c.errLocked;
    if (err.code === "missing") return c.errMissing;
    if (err.code === "not_found") return c.errNotFound;
    if (err.code === "quick_unavailable") return c.quickFailed;
    return err.message || c.error;
  }
  return err instanceof Error && err.message ? err.message : c.error;
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";

export const btn = {
  primary: `inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 ${focus}`,
  secondary: `inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition-colors duration-200 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 ${focus}`,
  /** High-contrast neutral action (Lock). Separate from `secondary` so Tailwind utilities never conflict. */
  ink: `inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 ${focus}`,
  danger: `inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-sm font-semibold text-rose-700 transition-colors duration-200 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300 ${focus}`,
  icon: `inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors duration-200 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 ${focus}`,
};

export const inputClass =
  "min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

export function PasswordInput({
  id,
  value,
  onChange,
  autoFocus,
  autoComplete = "current-password",
  mono = false,
  placeholder,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  autoComplete?: string;
  mono?: boolean;
  placeholder?: string;
}) {
  const c = useVaultCopy();
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex gap-2">
      <input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={placeholder}
        className={`${inputClass} ${mono ? "font-mono" : ""}`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? c.hide : c.show}
        aria-pressed={visible}
        className={btn.icon}
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

export function Spinner() {
  return <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />;
}

export function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-400">
      {message}
    </p>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${className}`}>
      {children}
    </div>
  );
}
