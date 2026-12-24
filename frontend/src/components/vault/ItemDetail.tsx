"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Copy, ExternalLink, Eye, EyeOff, Pencil, RefreshCw, Star, Trash2 } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { copySensitive } from "@/lib/platform/clipboard";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";
import type { AuditFinding } from "@/lib/vault/domain/audit";
import type { ItemSummary, SecretField } from "@/lib/vault/domain/types";
import { AttachmentGallery } from "./attachments/AttachmentGallery";
import { ENV_BADGE, KIND_ICON } from "./ItemList";
import { btn, ErrorText, useVaultCopy, vaultErrorText } from "./ui";

const REVEAL_MS = 20_000;

function useCopyFeedback() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const flash = (key: string) => {
    setCopiedKey(key);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopiedKey(null), 4_000);
  };
  return { copiedKey, flash };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-slate-100 py-3 last:border-b-0 dark:border-slate-800">
      <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2">{children}</dd>
    </div>
  );
}

function SecretRow({ itemId, field, label, mono = true, multiline = false, hint }: {
  itemId: string; field: SecretField; label: string; mono?: boolean; multiline?: boolean; hint?: string;
}) {
  const c = useVaultCopy();
  const { getSecret, clipboardSeconds } = useVaultSession();
  const [revealed, setRevealed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { copiedKey, flash } = useCopyFeedback();

  useEffect(() => {
    if (revealed === null) return;
    const t = setTimeout(() => setRevealed(null), REVEAL_MS);
    return () => clearTimeout(t);
  }, [revealed]);

  const copy = async () => {
    try {
      await copySensitive(await getSecret(itemId, field), clipboardSeconds);
      flash(field);
    } catch (err) {
      setError(vaultErrorText(err, c));
    }
  };

  return (
    <Row label={label}>
      <div className="min-w-0 flex-1">
        {revealed !== null ? (
          <p className={`${mono ? "font-mono" : ""} ${multiline ? "whitespace-pre-wrap" : "truncate"} break-all text-sm text-slate-900 dark:text-slate-100`}>
            {revealed}
          </p>
        ) : (
          <p className="font-mono text-sm tracking-widest text-slate-500 dark:text-slate-400">
            ••••••••••••{hint && <span className="tracking-normal">{hint}</span>}
          </p>
        )}
        {copiedKey === field && (
          <p className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400" aria-live="polite">
            {c.copied(clipboardSeconds)}
          </p>
        )}
        <ErrorText message={error} />
      </div>
      <button
        type="button"
        className={btn.icon}
        aria-label={revealed !== null ? c.hide : c.reveal}
        aria-pressed={revealed !== null}
        onClick={async () => {
          if (revealed !== null) return setRevealed(null);
          try {
            setRevealed(await getSecret(itemId, field));
          } catch (err) {
            setError(vaultErrorText(err, c));
          }
        }}
      >
        {revealed !== null ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
      <button type="button" className={btn.icon} aria-label={`${c.copy} ${label}`} onClick={() => void copy()}>
        {copiedKey === field ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      </button>
    </Row>
  );
}

function PlainRow({ label, value, copyable = false }: { label: string; value: string; copyable?: boolean }) {
  const c = useVaultCopy();
  const { clipboardSeconds } = useVaultSession();
  const { copiedKey, flash } = useCopyFeedback();
  return (
    <Row label={label}>
      <p className="min-w-0 flex-1 truncate text-sm text-slate-900 dark:text-slate-100">{value}</p>
      {copyable && (
        <button
          type="button"
          className={btn.icon}
          aria-label={`${c.copy} ${label}`}
          onClick={async () => {
            await copySensitive(value, clipboardSeconds);
            flash(label);
          }}
        >
          {copiedKey === label ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        </button>
      )}
    </Row>
  );
}

function TotpRow({ itemId }: { itemId: string }) {
  const c = useVaultCopy();
  const { totp, clipboardSeconds } = useVaultSession();
  const [state, setState] = useState<{ code: string; secondsRemaining: number; period: number } | null>(null);
  const { copiedKey, flash } = useCopyFeedback();

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await totp(itemId);
        if (cancelled) return;
        setState(r);
        timer = setTimeout(() => void tick(), 1_000);
      } catch {
        /* locked */
      }
    };
    void tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [itemId, totp]);

  if (!state) return null;
  const pct = (state.secondsRemaining / state.period) * 100;
  return (
    <Row label={c.totp}>
      <p className="flex-1 font-mono text-xl font-semibold tracking-[0.2em] text-slate-900 dark:text-slate-50">
        {state.code.replace(/(\d{3})(?=\d)/g, "$1 ")}
      </p>
      <span
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold text-slate-700 dark:text-slate-300"
        style={{ background: `conic-gradient(rgb(37 99 235) ${pct}%, rgb(226 232 240) 0)` }}
        aria-label={`${state.secondsRemaining}s`}
      >
        <span className="absolute inset-1 flex items-center justify-center rounded-full bg-white dark:bg-slate-900">
          {state.secondsRemaining}
        </span>
      </span>
      <button
        type="button"
        className={btn.icon}
        aria-label={`${c.copy} ${c.totp}`}
        onClick={async () => {
          await copySensitive(state.code, Math.min(clipboardSeconds, state.period));
          flash("totp");
        }}
      >
        {copiedKey === "totp" ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      </button>
    </Row>
  );
}

function fmtDate(iso: string | undefined, locale: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(locale === "id" ? "id-ID" : "en-US", { year: "numeric", month: "short", day: "numeric" });
}

function safeHref(url: string): string | null {
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

export function ItemDetail({
  item,
  findings,
  onEdit,
  onDeleted,
}: {
  item: ItemSummary;
  findings: AuditFinding[];
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const c = useVaultCopy();
  const { locale } = useAppPrefs();
  const { remove, markRotated } = useVaultSession();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const Icon = KIND_ICON[item.kind];
  const attachmentsFirst = item.kind === "image" || item.kind === "file";

  return (
    <article className="flex flex-col gap-4">
      <header className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-50">
            <span className="truncate">{item.title}</span>
            {item.favorite && <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" aria-label={c.favorite} />}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {c.updated} {fmtDate(item.updatedAt, locale)}
          </p>
        </div>
        <button type="button" onClick={onEdit} className={btn.secondary}>
          <Pencil className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{c.edit}</span>
        </button>
      </header>

      {findings.length > 0 && (
        <ul className="flex flex-col gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
          {findings.map((f) => (
            <li key={f.type} className="flex items-center gap-2 text-sm font-medium text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {c.findings[f.type]}
              {f.dueAt && <span className="font-mono text-xs">· {fmtDate(f.dueAt, locale)}</span>}
            </li>
          ))}
        </ul>
      )}

      {attachmentsFirst && <AttachmentGallery attachments={item.attachments ?? []} />}

      {(!attachmentsFirst || item.hasNotes || item.tags.length > 0) && (
        <dl className="rounded-xl border border-slate-200 px-4 dark:border-slate-800">
          {item.kind === "login" && (
            <>
              {item.subtitle && <PlainRow label={c.username} value={item.subtitle} copyable />}
              <SecretRow itemId={item.id} field="password" label={c.password} />
              {item.hasTotp && <TotpRow itemId={item.id} />}
              {item.urls?.map((u) => {
                const href = safeHref(u);
                return (
                  <Row key={u} label={c.website}>
                    <p className="min-w-0 flex-1 truncate text-sm text-slate-900 dark:text-slate-100">{u}</p>
                    {href && (
                      <a href={href} target="_blank" rel="noopener noreferrer" className={btn.icon} aria-label={`${c.website}: ${u}`}>
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </a>
                    )}
                  </Row>
                );
              })}
              <PlainRow label={c.passwordAge} value={fmtDate(item.passwordChangedAt, locale)} />
            </>
          )}
          {item.kind === "apiKey" && (
            <>
              <Row label={c.provider}>
                <p className="flex-1 text-sm text-slate-900 dark:text-slate-100">{item.provider}</p>
                {item.environment && (
                  <span className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${ENV_BADGE[item.environment]}`}>
                    {item.environment}
                  </span>
                )}
              </Row>
              <SecretRow itemId={item.id} field="secret" label={c.secret} hint={item.secretHint} />
              {item.keyId && <PlainRow label={c.keyId} value={item.keyId} copyable />}
              {item.envVarName && <PlainRow label={c.envVar} value={item.envVarName} copyable />}
              {item.project && <PlainRow label={c.project} value={item.project} />}
              {item.scopes && item.scopes.length > 0 && <PlainRow label={c.scopes} value={item.scopes.join(", ")} />}
              <PlainRow label={c.expiresAt} value={fmtDate(item.expiresAt, locale)} />
              {item.rotateEveryDays && (
                <Row label={c.lastRotated}>
                  <p className="flex-1 text-sm text-slate-900 dark:text-slate-100">
                    {fmtDate(item.lastRotatedAt, locale)} <span className="text-slate-500">· {item.rotateEveryDays}d</span>
                  </p>
                  <button
                    type="button"
                    className={btn.secondary}
                    onClick={async () => {
                      try {
                        await markRotated(item.id);
                      } catch (err) {
                        setError(vaultErrorText(err, c));
                      }
                    }}
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">{c.markRotated}</span>
                  </button>
                </Row>
              )}
            </>
          )}
          {item.kind === "note" && <SecretRow itemId={item.id} field="body" label={c.body} mono={false} multiline />}
          {item.hasNotes && <SecretRow itemId={item.id} field="notes" label={c.notesLabel} mono={false} multiline />}
          {item.tags.length > 0 && <PlainRow label={c.tags.split(" (")[0]} value={item.tags.join(", ")} />}
        </dl>
      )}

      {!attachmentsFirst && item.attachments && <AttachmentGallery attachments={item.attachments} />}

      <ErrorText message={error} />

      <div className="flex flex-wrap items-center gap-2">
        {confirmDelete ? (
          <>
            <span className="text-sm text-slate-700 dark:text-slate-300">{c.confirmDelete}</span>
            <button
              type="button"
              className={btn.danger}
              onClick={async () => {
                try {
                  await remove(item.id);
                  onDeleted();
                } catch (err) {
                  setError(vaultErrorText(err, c));
                }
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {c.delete}
            </button>
            <button type="button" className={btn.secondary} onClick={() => setConfirmDelete(false)}>
              {c.cancel}
            </button>
          </>
        ) : (
          <button type="button" className={btn.danger} onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {c.delete}
          </button>
        )}
      </div>
    </article>
  );
}
