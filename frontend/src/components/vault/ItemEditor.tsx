"use client";

import { useEffect, useState } from "react";
import { Sparkles, Star } from "lucide-react";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";
import { parseTotpInput } from "@/lib/vault/crypto/totp";
import { detectProvider } from "@/lib/vault/domain/providerDetect";
import type { ApiKeyEnvironment, AttachmentRef, ItemDraft, ItemKind, ItemSummary, VaultItem } from "@/lib/vault/domain/types";
import { AttachmentPicker, usePendingFiles } from "./attachments/AttachmentPicker";
import { PasswordGenerator } from "./PasswordGenerator";
import { StrengthMeter } from "./StrengthMeter";
import { btn, ErrorText, Field, inputClass, PasswordInput, Spinner, useVaultCopy, vaultErrorText } from "./ui";

interface FormState {
  kind: ItemKind;
  title: string;
  tags: string;
  favorite: boolean;
  notes: string;
  username: string;
  password: string;
  urls: string;
  totpInput: string;
  provider: string;
  secret: string;
  keyId: string;
  environment: ApiKeyEnvironment;
  scopes: string;
  project: string;
  expiresAt: string;
  rotateEveryDays: string;
  envVarName: string;
  body: string;
}

const EMPTY: Omit<FormState, "kind"> = {
  title: "", tags: "", favorite: false, notes: "", username: "", password: "", urls: "", totpInput: "",
  provider: "", secret: "", keyId: "", environment: "dev", scopes: "", project: "", expiresAt: "",
  rotateEveryDays: "", envVarName: "", body: "",
};

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const dateInput = (iso?: string) => (iso ? iso.slice(0, 10) : "");

function fromItem(item: VaultItem): FormState {
  const base = { ...EMPTY, kind: item.kind, title: item.title, tags: item.tags.join(", "), favorite: item.favorite, notes: item.notes ?? "" };
  if (item.kind === "login") {
    return { ...base, username: item.username, password: item.password, urls: item.urls.join(", "), totpInput: item.totp?.secret ?? "" };
  }
  if (item.kind === "apiKey") {
    return {
      ...base, provider: item.provider, secret: item.secret, keyId: item.keyId ?? "", environment: item.environment,
      scopes: (item.scopes ?? []).join(", "), project: item.project ?? "", expiresAt: dateInput(item.expiresAt),
      rotateEveryDays: item.rotateEveryDays ? String(item.rotateEveryDays) : "", envVarName: item.envVarName ?? "",
    };
  }
  if (item.kind === "image" || item.kind === "file") return base;
  return { ...base, body: item.body };
}

function toDraft(f: FormState, id?: string): ItemDraft {
  const common = { id, title: f.title, tags: list(f.tags), favorite: f.favorite, notes: f.notes || undefined };
  if (f.kind === "login") {
    const totp = f.totpInput.trim() ? parseTotpInput(f.totpInput).config : undefined;
    return { ...common, kind: "login", username: f.username, password: f.password, urls: list(f.urls), totp };
  }
  if (f.kind === "apiKey") {
    return {
      ...common, kind: "apiKey", provider: f.provider, secret: f.secret, keyId: f.keyId || undefined,
      environment: f.environment, scopes: f.scopes ? list(f.scopes) : undefined, project: f.project || undefined,
      expiresAt: f.expiresAt ? new Date(`${f.expiresAt}T00:00:00`).toISOString() : undefined,
      rotateEveryDays: f.rotateEveryDays ? Number(f.rotateEveryDays) : undefined,
      envVarName: f.envVarName || undefined,
    };
  }
  if (f.kind === "image") return { ...common, kind: "image" };
  if (f.kind === "file") return { ...common, kind: "file" };
  return { ...common, kind: "note", body: f.body };
}

export function ItemEditor({
  kind,
  editId,
  onSaved,
  onCancel,
}: {
  kind: ItemKind;
  editId?: string;
  onSaved: (s: ItemSummary) => void;
  onCancel: () => void;
}) {
  const c = useVaultCopy();
  const { upsert, getItem } = useVaultSession();
  const [form, setForm] = useState<FormState>({ ...EMPTY, kind });
  const [loading, setLoading] = useState(Boolean(editId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showGen, setShowGen] = useState(false);
  const [providerTouched, setProviderTouched] = useState(Boolean(editId));
  const [kept, setKept] = useState<AttachmentRef[]>([]);
  const files = usePendingFiles();

  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    getItem(editId)
      .then((item) => {
        if (cancelled) return;
        setForm(fromItem(item));
        setKept(item.attachments ?? []);
      })
      .catch((err) => !cancelled && setError(vaultErrorText(err, c)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [editId, getItem, c]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const onSecretChange = (v: string) => {
    setForm((f) => {
      const next = { ...f, secret: v };
      if (!providerTouched) {
        const guess = detectProvider(v);
        if (guess) {
          next.provider = guess.provider;
          if (guess.environment) next.environment = guess.environment;
          if (!f.envVarName) next.envVarName = guess.envVarName;
          if (!f.title) next.title = guess.provider;
        }
      }
      return next;
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const saved = await upsert({ ...toDraft(form, editId), attachments: kept }, files.toUpload());
      setForm({ ...EMPTY, kind }); // drop secrets from component state
      files.clear();
      onSaved(saved);
    } catch (err) {
      setError(vaultErrorText(err, c));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Spinner /> …
      </div>
    );
  }

  const heading = editId
    ? c.edit
    : { login: c.addLogin, apiKey: c.addApiKey, note: c.addNote, image: c.addImage, file: c.addDocument }[kind];
  const attachmentsFirst = form.kind === "image" || form.kind === "file";
  const picker = (
    <AttachmentPicker
      mode={form.kind === "image" ? "images" : "any"}
      kept={kept}
      onRemoveKept={(id) => setKept((list) => list.filter((a) => a.id !== id))}
      files={files}
    />
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" autoComplete="off">
      <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">{heading}</h2>

      {form.kind === "apiKey" && (
        <Field label={c.secret}>
          {(id) => <PasswordInput id={id} value={form.secret} onChange={onSecretChange} autoComplete="off" mono autoFocus={!editId} />}
        </Field>
      )}

      <Field label={c.titleLabel}>
        {(id) => <input id={id} value={form.title} onChange={(e) => set("title", e.target.value)} required maxLength={200} autoFocus={!editId && form.kind !== "apiKey"} className={inputClass} />}
      </Field>

      {attachmentsFirst && picker}

      {form.kind === "login" && (
        <>
          <Field label={c.username}>
            {(id) => <input id={id} value={form.username} onChange={(e) => set("username", e.target.value)} autoComplete="off" spellCheck={false} className={inputClass} />}
          </Field>
          <div className="flex flex-col gap-2">
            <Field label={c.password}>
              {(id) => <PasswordInput id={id} value={form.password} onChange={(v) => set("password", v)} autoComplete="new-password" mono />}
            </Field>
            <StrengthMeter password={form.password} userInputs={[form.title, form.username]} />
            <button type="button" onClick={() => setShowGen((v) => !v)} aria-expanded={showGen} className={`${btn.secondary} self-start`}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {c.generate}
            </button>
            {showGen && (
              <PasswordGenerator
                onUse={(pw) => {
                  set("password", pw);
                  setShowGen(false);
                }}
              />
            )}
          </div>
          <Field label={c.website}>
            {(id) => <input id={id} value={form.urls} onChange={(e) => set("urls", e.target.value)} placeholder="https://github.com" inputMode="url" className={inputClass} />}
          </Field>
          <Field label={c.totpInput}>
            {(id) => <PasswordInput id={id} value={form.totpInput} onChange={(v) => set("totpInput", v)} autoComplete="off" mono />}
          </Field>
        </>
      )}

      {form.kind === "apiKey" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={c.provider}>
            {(id) => (
              <input id={id} value={form.provider} onChange={(e) => { setProviderTouched(true); set("provider", e.target.value); }} className={inputClass} />
            )}
          </Field>
          <Field label={c.environment}>
            {(id) => (
              <select id={id} value={form.environment} onChange={(e) => set("environment", e.target.value as ApiKeyEnvironment)} className={inputClass}>
                <option value="dev">dev</option>
                <option value="staging">staging</option>
                <option value="prod">prod</option>
              </select>
            )}
          </Field>
          <Field label={c.envVar}>
            {(id) => <input id={id} value={form.envVarName} onChange={(e) => set("envVarName", e.target.value.toUpperCase())} className={`${inputClass} font-mono`} placeholder="OPENAI_API_KEY" />}
          </Field>
          <Field label={c.project}>
            {(id) => <input id={id} value={form.project} onChange={(e) => set("project", e.target.value)} className={inputClass} />}
          </Field>
          <Field label={c.keyId}>
            {(id) => <input id={id} value={form.keyId} onChange={(e) => set("keyId", e.target.value)} className={`${inputClass} font-mono`} />}
          </Field>
          <Field label={c.scopes}>
            {(id) => <input id={id} value={form.scopes} onChange={(e) => set("scopes", e.target.value)} className={inputClass} />}
          </Field>
          <Field label={c.expiresAt}>
            {(id) => <input id={id} type="date" value={form.expiresAt} onChange={(e) => set("expiresAt", e.target.value)} className={inputClass} />}
          </Field>
          <Field label={c.rotateEvery}>
            {(id) => <input id={id} type="number" min={1} max={3650} inputMode="numeric" value={form.rotateEveryDays} onChange={(e) => set("rotateEveryDays", e.target.value)} className={inputClass} />}
          </Field>
        </div>
      )}

      {form.kind === "note" && (
        <Field label={c.body}>
          {(id) => <textarea id={id} value={form.body} onChange={(e) => set("body", e.target.value)} rows={8} spellCheck={false} className={`${inputClass} py-2`} />}
        </Field>
      )}

      {form.kind !== "note" && (
        <Field label={c.notesLabel}>
          {(id) => <textarea id={id} value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} className={`${inputClass} py-2`} />}
        </Field>
      )}

      {!attachmentsFirst && picker}

      <Field label={c.tags}>
        {(id) => <input id={id} value={form.tags} onChange={(e) => set("tags", e.target.value)} className={inputClass} />}
      </Field>

      <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
        <input type="checkbox" checked={form.favorite} onChange={(e) => set("favorite", e.target.checked)} className="h-4 w-4 accent-amber-500" />
        <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
        {c.favorite}
      </label>

      <ErrorText message={error} />

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={btn.primary}>
          {busy && <Spinner />}
          {busy ? c.saving : c.save}
        </button>
        <button type="button" onClick={onCancel} className={btn.secondary}>
          {c.cancel}
        </button>
      </div>
    </form>
  );
}
